import { lookup } from 'node:dns/promises';
import { request } from 'node:https';
import { BlockList, isIP } from 'node:net';

const excluded = new BlockList();
for (const [network, prefix] of [
  ['0.0.0.0', 8], ['10.0.0.0', 8], ['100.64.0.0', 10], ['127.0.0.0', 8],
  ['169.254.0.0', 16], ['172.16.0.0', 12], ['192.0.0.0', 24], ['192.0.2.0', 24],
  ['192.31.196.0', 24], ['192.52.193.0', 24], ['192.88.99.0', 24], ['192.168.0.0', 16], ['192.175.48.0', 24], ['198.18.0.0', 15], ['198.51.100.0', 24],
  ['203.0.113.0', 24], ['224.0.0.0', 3],
] as const) excluded.addSubnet(network, prefix);
for (const [network, prefix] of [
  ['2001::', 23], ['2001:db8::', 32], ['2002::', 16], ['3fff::', 20],
] as const) excluded.addSubnet(network, prefix, 'ipv6');
const globalV6 = new BlockList();
globalV6.addSubnet('2000::', 3, 'ipv6');

export function publicAddress(address: string) {
  const family = isIP(address);
  if (family === 4) return !excluded.check(address);
  return family === 6 && !address.includes('%') && globalV6.check(address, 'ipv6') && !excluded.check(address, 'ipv6');
}

const maxBytes = 128 * 1024;
const crawler = 'GrowthSuiteAudit';
export function websiteUrl(value: string, base?: URL): URL {
  if (value.length > 2048 || /[\\\u0000-\u0020\u007f]/.test(value)) throw new Error('Invalid URL');
  const url = new URL(value, base);
  if (url.protocol !== 'https:' || url.username || url.password || url.port || url.search ||
    isIP(url.hostname) || !/^[a-z0-9-]+(?:\.[a-z0-9-]+)+$/.test(url.hostname) ||
    /\.(?:localhost|local|internal|test|invalid|example|onion|arpa)$/.test(url.hostname)) throw new Error('Invalid URL');
  if (base && url.origin !== base.origin) throw new Error('Outside verified origin');
  url.hash = '';
  return url;
}

type Address = { address: string; family: number };
export async function resolvePublic(host: string, resolve = (name: string) => lookup(name, { all: true })) {
  const addresses = await resolve(host);
  if (!addresses.length || addresses.length > 32 ||
    addresses.some(({ address, family }) => family !== isIP(address) || !publicAddress(address))) {
    throw new Error('Blocked destination');
  }
  return addresses[0];
}

export type CrawlResponse = { status: number; location?: string; body: string; mediaType: string };
export type CrawlTransport = (url: URL, signal: AbortSignal) => Promise<CrawlResponse>;

function untilAbort<T>(signal: AbortSignal, run: () => Promise<T>): Promise<T> {
  return new Promise((resolve, reject) => {
    if (signal.aborted) { reject(new Error('Crawler deadline')); return; }
    const abort = () => reject(new Error('Crawler deadline'));
    signal.addEventListener('abort', abort, { once: true });
    Promise.resolve().then(() => {
      if (signal.aborted) throw new Error('Crawler deadline');
      return run();
    }).then(resolve, reject).finally(() => signal.removeEventListener('abort', abort));
  });
}

function pinnedRequest(url: URL, address: Address, signal: AbortSignal, send: typeof request): Promise<CrawlResponse> {
  return new Promise((resolve, reject) => {
    const family = address.family === 4 ? 'ipv4' : 'ipv6';
    const pin = new BlockList();
    pin.addAddress(address.address, family);
    let connected = false;
    const req = send(url, {
      agent: false,
      family: address.family,
      lookup: (_hostname, _options, callback) => callback(null, address.address, address.family),
      signal, maxHeaderSize: 8192, headers: { 'User-Agent': crawler, 'Accept-Encoding': 'identity' },
    }, response => {
      if (!connected) {
        response.destroy();
        reject(new Error('Blocked connection'));
        return;
      }
      const status = response.statusCode ?? 0;
      const mediaType = (response.headers['content-type'] ?? '').split(';')[0].trim().toLowerCase();
      if (status !== 200 || !['text/html', 'application/xhtml+xml', 'text/plain', 'text/xml', 'application/xml'].includes(mediaType)) {
        response.destroy();
        resolve({ status, location: response.headers.location, body: '', mediaType });
        return;
      }
      if ((response.headers['content-encoding'] && response.headers['content-encoding'] !== 'identity') ||
        Number(response.headers['content-length']) > maxBytes) {
        response.destroy();
        reject(new Error('Response limit'));
        return;
      }
      let bytes = 0;
      const chunks: Buffer[] = [];
      response.on('error', reject);
      response.on('data', (chunk: Buffer) => {
        bytes += chunk.length;
        if (bytes > maxBytes) {
          response.destroy(new Error('Response limit'));
          return;
        }
        chunks.push(chunk);
      });
      response.on('end', () => resolve({ status, body: Buffer.concat(chunks).toString('utf8'), mediaType }));
    });
    req.on('socket', socket => {
      const verifyPeer = () => {
        const peer = socket.remoteAddress;
        if (!peer || isIP(peer) !== address.family || !pin.check(peer, family)) {
          req.destroy(new Error('Blocked connection'));
          return;
        }
        connected = true;
      };
      if (socket.remoteAddress) verifyPeer();
      else socket.once('connect', verifyPeer);
    });
    req.on('error', reject);
    req.end();
  });
}

// The caller supplies an origin from a server-verified website grant.
export function createPublicPageFetcher(
  verifiedOrigin: URL,
  resolve?: Parameters<typeof resolvePublic>[1],
  send: typeof request = request,
): CrawlTransport {
  const origin = websiteUrl(verifiedOrigin.href);
  return async (url, signal) => {
    try {
      const target = websiteUrl(url.href, origin);
      const address = await untilAbort(signal, () => resolvePublic(target.hostname, resolve));
      return await untilAbort(signal, () => pinnedRequest(target, address, signal, send));
    } catch {
      throw new Error('Website request unavailable');
    }
  };
}

async function readPage(start: URL, root: URL, transport: CrawlTransport, signal: AbortSignal, allowed: (url: URL) => boolean) {
  let url = start;
  for (let hop = 0; hop <= 2; hop++) {
    signal.throwIfAborted();
    if (!allowed(url)) throw new Error('Robots restriction');
    const deadline = AbortSignal.any([signal, AbortSignal.timeout(2500)]);
    const target = new URL(url.href);
    const response = await untilAbort(deadline, () => transport(target, deadline));
    if (Buffer.byteLength(response.body) > maxBytes) throw new Error('Response limit');
    if (![301, 302, 303, 307, 308].includes(response.status)) return { ...response, url };
    if (!response.location || hop === 2) throw new Error('Redirect limit');
    url = websiteUrl(response.location, root);
  }
  throw new Error('Redirect limit');
}

// Deliberately conservative subset. Restrictions from all groups are honored.
// Wildcards, unknown encodings and crawl delays require a full parser before crawling.
function robotsPolicy(body: string) {
  const paths: string[] = [];
  let supported = true;
  for (const line of body.split(/\r?\n/)) {
    const directive = line.split('#', 1)[0];
    const colon = directive.indexOf(':');
    if (colon < 0) continue;
    const key = directive.slice(0, colon).trim().toLowerCase();
    const value = directive.slice(colon + 1).trim();
    if (key === 'crawl-delay' || (key === 'disallow' && value && !/^\/[a-z0-9/_?.=&-]*$/i.test(value))) supported = false;
    if (key === 'disallow' && value) paths.push(value);
  }
  return { restrictions: paths.length, supported, allows: (url: URL) =>
    supported && !url.pathname.includes('%') && !url.search.includes('%') && !paths.some(path => (url.pathname + url.search).startsWith(path)) };
}

function attributes(tag: string) {
  const result = new Map<string, string>();
  for (const match of tag.matchAll(/(?:^|\s)([\w:-]{1,100})\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s"'=<>\x60]+))/g)) {
    const key = match[1].toLowerCase();
    if (!result.has(key)) result.set(key, match[2] ?? match[3] ?? match[4]);
  }
  return result;
}

export function inspectHtml(html: string) {
  if (Buffer.byteLength(html) > maxBytes) throw new Error('Response limit');
  const lowercaseHtml = html.replace(/[A-Z]/g, letter => letter.toLowerCase());
  let validJsonLd = 0;
  let invalidJsonLd = 0;
  let titleCount = 0;
  let descriptionCount = 0;
  const titleLengths: number[] = [];
  const headings: number[] = [];
  const links: string[] = [];
  const descriptions: number[] = [];
  const rawTextTags = new Set(['title', 'script', 'style', 'template', 'textarea', 'iframe', 'noscript']);
  let cursor = 0;
  while (cursor < html.length) {
    const start = html.indexOf('<', cursor);
    if (start < 0) break;
    if (html.startsWith('<!--', start)) {
      const end = html.indexOf('-->', start + 4);
      if (end < 0) break;
      cursor = end + 3;
      continue;
    }
    const name = /^[a-z][a-z0-9:-]{0,63}(?=[\s/>])/.exec(lowercaseHtml.slice(start + 1, start + 67))?.[0];
    if (!name) { cursor = start + 1; continue; }
    let end = start + 1 + name.length;
    let quote = '';
    for (; end < html.length; end++) {
      const character = html[end];
      if (quote) {
        if (character === quote) quote = '';
      } else if (character === '>' || character === '<') break;
      else if (character === '"' || character === "'") quote = character;
    }
    cursor = end;
    if (html[end] !== '>') continue;
    cursor++;
    const attrs = attributes(html.slice(start + 1 + name.length, Math.min(end, start + 4096)));
    if (rawTextTags.has(name)) {
      const close = new RegExp('</' + name + '\\s*>', 'g');
      close.lastIndex = cursor;
      const match = close.exec(lowercaseHtml);
      if (!match) break;
      const contents = html.slice(cursor, match.index);
      cursor = close.lastIndex;
      if (name === 'title') {
        titleCount++;
        if (titleLengths.length < 10) titleLengths.push(contents.trim().length);
      }
      if (name === 'script' && attrs.get('type')?.toLowerCase() === 'application/ld+json') {
        try {
          const parsed: unknown = JSON.parse(contents);
          if (!parsed || typeof parsed !== 'object') throw new Error('Invalid JSON-LD');
          validJsonLd++;
        } catch { invalidJsonLd++; }
      }
      continue;
    }
    if (name === 'meta' && attrs.get('name')?.toLowerCase() === 'description') {
      descriptionCount++;
      if (descriptions.length < 10) descriptions.push(attrs.get('content')?.trim().length ?? 0);
    }
    if (/^h[1-6]$/.test(name) && headings.length < 100) headings.push(Number(name[1]));
    if (name === 'a' && links.length < 32) {
      const href = attrs.get('href');
      if (href && !href.startsWith('#') && !href.includes('&')) links.push(href);
    }
  }
  const recommendations = [
    ...(titleCount !== 1 || !titleLengths[0] ? ['review_title'] : []),
    ...(descriptionCount !== 1 || !descriptions[0] ? ['review_meta_description'] : []),
    ...(headings.filter(level => level === 1).length !== 1 ||
      headings.some((level, i) => i > 0 && level > headings[i - 1] + 1) ? ['review_heading_structure'] : []),
    ...(invalidJsonLd ? ['repair_json_ld'] : []),
  ];
  return { titleLengths, descriptionLengths: descriptions.slice(0, 10), headings, links, validJsonLd, invalidJsonLd, recommendations };
}

/** Same-origin, HTTPS crawl. One entry page and up to four links, with no recursive traversal. */
export async function auditWebsite(origin: string, transport: CrawlTransport, outer?: AbortSignal) {
  const root = websiteUrl(origin);
  const signal = AbortSignal.any([AbortSignal.timeout(8000), ...(outer ? [outer] : [])]);
  const robots = await readPage(new URL('/robots.txt', root), root, transport, signal, url => url.pathname === '/robots.txt');
  const policy = robotsPolicy(robots.status === 200 ? robots.body : '');
  const canCrawl = robots.status === 404 || (robots.status === 200 && robots.mediaType === 'text/plain' && policy.supported);
  const result = { robotsStatus: robots.status, restrictions: policy.restrictions, sitemapStatus: 0,
    sitemapEntries: 0, pages: 0, linksChecked: 0, brokenLinks: 0, unavailableLinks: 0,
    recommendations: [] as string[], headingLevels: [] as number[], titleLengths: [] as number[],
    descriptionLengths: [] as number[], validJsonLd: 0, invalidJsonLd: 0 };
  if (!canCrawl) return { ...result, recommendations: ['review_robots_availability'] };
  const sitemap = new URL('/sitemap.xml', root);
  if (policy.allows(sitemap)) {
    const response = await readPage(sitemap, root, transport, signal, policy.allows);
    result.sitemapStatus = response.status;
    if (response.status === 200 && /^(application|text)\/xml$/.test(response.mediaType) &&
      !/<!DOCTYPE|<!ENTITY/i.test(response.body)) result.sitemapEntries = [...response.body.matchAll(/<loc\s*>[^<]+<\/loc\s*>/gi)].length;
    if (!result.sitemapEntries) result.recommendations.push('review_sitemap');
  }
  if (!policy.allows(root)) return { ...result, recommendations: [...result.recommendations, 'review_robots_restriction'] };
  const page = await readPage(root, root, transport, signal, policy.allows);
  if (page.status !== 200 || !['text/html', 'application/xhtml+xml'].includes(page.mediaType)) return { ...result, recommendations: [...result.recommendations, 'review_entry_page'] };
  const { links, headings, recommendations, ...inspection } = inspectHtml(page.body);
  const seen = new Set([root.href, page.url.href]);
  for (const href of links) {
    if (result.linksChecked === 4 || signal.aborted) break;
    let link: URL;
    try { link = websiteUrl(href, page.url); } catch { continue; }
    if (seen.has(link.href) || !policy.allows(link)) continue;
    seen.add(link.href);
    result.linksChecked++;
    try {
      const response = await readPage(link, root, transport, signal, policy.allows);
      if ([404, 410].includes(response.status)) result.brokenLinks++;
      else if (response.status >= 400) result.unavailableLinks++;
    } catch {
      if (signal.aborted) throw new Error('Crawler deadline');
      result.unavailableLinks++;
    }
  }
  if (result.brokenLinks) recommendations.push('repair_broken_internal_links');
  return { ...result, ...inspection, pages: 1, headingLevels: headings, recommendations: [...result.recommendations, ...recommendations] };
}
