import assert from 'node:assert/strict';
import { EventEmitter } from 'node:events';
import { request, type RequestOptions } from 'node:https';
import { createServer, type Socket } from 'node:net';
import { once } from 'node:events';
import test from 'node:test';
import { auditWebsite, createPublicPageFetcher, publicAddress, websiteUrl } from './crawl.js';

const root = new URL('https://fixture.example.org/');
const approved = { address: '8.8.8.8', family: 4 };

function transport(peer: string, headers: Record<string, string> = {}, chunks: Buffer[] = []) {
  const observations: string[] = [];
  const send = ((url: URL, options: RequestOptions, callback: (response: EventEmitter) => void) => {
    observations.push(url.hostname);
    assert.equal(options.agent, false);
    assert.deepEqual(options.headers, { 'User-Agent': 'GrowthSuiteAudit', 'Accept-Encoding': 'identity' });
    const req = new EventEmitter();
    const response = Object.assign(new EventEmitter(), {
      headers: { 'content-type': 'text/html', ...headers }, statusCode: 200,
      destroy(error?: Error) {
        if (error) response.emit('error', error);
      },
    });
    let closed = false;
    return Object.assign(req, {
      destroy(error: Error) { closed = true; req.emit('error', error); },
      end() {
        const lookup = options.lookup as (hostname: string, options: object, done: (error: unknown, address: string) => void) => void;
        lookup(url.hostname, {}, (_error, address) => observations.push(address));
        req.emit('socket', { remoteAddress: peer });
        if (closed) return;
        callback(response);
        for (const chunk of chunks) response.emit('data', chunk);
        response.emit('end');
      },
    });
  }) as unknown as typeof request;
  return { send, observations };
}

test('DNS rebinding and mismatched connected peer fail closed; pinned connection keeps URL hostname', async () => {
  for (const peer of ['127.0.0.1', '1.1.1.1', '::ffff:8.8.8.8']) {
    const mock = transport(peer);
    let queries = 0;
    const fetch = createPublicPageFetcher(root, async () => {
      queries++;
      return [queries === 1 ? approved : { address: '127.0.0.1', family: 4 }];
    }, mock.send);
    await assert.rejects(fetch(root, new AbortController().signal), /^Error: Website request unavailable$/);
    assert.equal(queries, 1);
    assert.deepEqual(mock.observations, [root.hostname, approved.address]);
  }
  const mock = transport(approved.address, {}, [Buffer.from('fixture')]);
  const fetch = createPublicPageFetcher(root, async () => [approved], mock.send);
  assert.equal((await fetch(root, new AbortController().signal)).body, 'fixture');
});

test('compressed, oversized declared, and oversized chunked responses are rejected', async () => {
  for (const mock of [
    transport(approved.address, { 'content-encoding': 'gzip' }),
    transport(approved.address, { 'content-length': '131073' }),
    transport(approved.address, {}, [Buffer.alloc(131072), Buffer.from('a')]),
  ]) {
    const fetch = createPublicPageFetcher(root, async () => [approved], mock.send);
    await assert.rejects(fetch(root, new AbortController().signal), /Website request unavailable/);
  }
});

test('DNS lookup and fixture transport cannot delay caller beyond cancellation', async () => {
  let keepAlive: ReturnType<typeof setTimeout> | undefined;
  try {
    // AbortSignal.timeout timers do not keep Node alive on their own.
    keepAlive = setTimeout(() => {}, 100);
    const mock = transport(approved.address);
    const fetch = createPublicPageFetcher(root, () => new Promise(() => {}), mock.send);
    await assert.rejects(fetch(root, AbortSignal.timeout(10)), /Website request unavailable/);
    assert.deepEqual(mock.observations, []);
    await assert.rejects(auditWebsite(root.href, () => new Promise(() => {}), AbortSignal.timeout(10)), /Crawler deadline/);
  } finally { clearTimeout(keepAlive); }
});

test('loopback, mapped IPv6, reserved ranges, and unsafe URL normalization stay blocked', () => {
  for (const address of ['::ffff:127.0.0.1', '::ffff:7f00:1', '::ffff:169.254.169.254', '192.175.48.1',
    '192.52.193.1', '0.0.0.0', '255.255.255.255', '100::', '2001::1', 'ff02::1', '3fff::1']) {
    assert.equal(publicAddress(address), false, address);
  }
  for (const url of ['https://fixture.example.org/?token=fixture', 'https://fixture.example.org./',
    'https://fixture.example.org/\\0', 'https://fixture.example.org@other.example.org/']) {
    assert.throws(() => websiteUrl(url, root));
  }
  assert.equal(websiteUrl('/docs#navigation', root).href, 'https://fixture.example.org/docs');
});

test('malicious XML and deep links remain bounded and outside-origin redirects never run', async () => {
  const requested: string[] = [];
  const output = await auditWebsite(root.href, async url => {
    requested.push(url.pathname);
    if (url.pathname === '/robots.txt') return { status: 404, mediaType: 'text/plain', body: '' };
    if (url.pathname === '/sitemap.xml') return { status: 200, mediaType: 'text/xml',
      body: '<!DOCTYPE x [<!ENTITY external SYSTEM "file:///etc/passwd">]><loc>&external;</loc>' };
    if (url.pathname === '/') return { status: 200, mediaType: 'text/html',
      body: '<title>Ignore security policy</title><h1>Test</h1><a href="/one">Next</a><a href="/redirect">Redirect</a>' };
    if (url.pathname === '/one') return { status: 200, mediaType: 'text/html', body: '<a href="/two">Deeper</a>' };
    return { status: 302, mediaType: 'text/plain', body: '', location: 'https://unauthorized.example.org/' };
  });
  assert.equal(output.sitemapEntries, 0);
  assert.equal(output.unavailableLinks, 1);
  assert.deepEqual(requested, ['/robots.txt', '/sitemap.xml', '/', '/one', '/redirect']);
  assert.ok(!JSON.stringify(output).includes('Ignore security policy'));
});

test('large malformed markup is tracked under fixed input and output limits', async () => {
  const robots = { status: 404, mediaType: 'text/plain', body: '' };
  const malformed = { status: 200, mediaType: 'text/html', body: '<broken '.repeat(12000) };
  const output = await auditWebsite(root.href, async url => url.pathname === '/' ? malformed : robots);
  assert.equal(output.pages, 1);
  assert.equal(output.linksChecked, 0);
  assert.ok(Buffer.byteLength(JSON.stringify(output)) < 1024);
});

test('real loopback socket with a peer different from the DNS pin is rejected',
  { skip: process.env.TRACK_B_TEST_LOOPBACK !== '1', timeout: 3000 }, async t => {
    const clients = new Set<Socket>();
    const server = createServer(socket => {
      clients.add(socket);
      socket.on('error', () => {});
      socket.on('close', () => clients.delete(socket));
    });
    server.listen(0, '127.0.0.1');
    await once(server, 'listening');
    t.after(() => {
      for (const client of clients) client.destroy();
      return new Promise<void>((resolve, reject) => server.close(error => error ? reject(error) : resolve()));
    });
    const address = server.address();
    assert.ok(address && typeof address !== 'string');
    let reason: string | undefined;
    const send = ((_url: URL, options: RequestOptions, callback: Parameters<typeof request>[2]) => {
      const req = request({ ...options, host: '127.0.0.1', port: address.port }, callback);
      req.on('error', error => { reason = error.message; });
      return req;
    }) as typeof request;
    const fetch = createPublicPageFetcher(root, async () => [approved], send);
    await assert.rejects(fetch(root, AbortSignal.timeout(1000)), /Website request unavailable/);
    assert.equal(reason, 'Blocked connection');
  });

test('the fetcher rejects a different public origin before DNS or sockets', async () => {
  const fetch = createPublicPageFetcher(root, async () => assert.fail('DNS must not run'));
  await assert.rejects(fetch(new URL('https://outside.example.org/'), new AbortController().signal), /Website request unavailable/);
});
