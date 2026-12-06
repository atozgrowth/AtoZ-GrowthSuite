// Synthetic envelope only, passed between the disposable SQL runner and the existing vault helper.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { openAdsEnvelope, sealAdsEnvelope } from '../src/growth-integrations/tenant-google-ads.ts';

const first = '10000000-0000-4000-8000-000000000001';
const second = '10000000-0000-4000-8000-000000000002';
const connection = '20000000-0000-4000-8000-000000000001';
const synthetic = 'fixture-postgres-value';
const purpose = 'track-b-postgres-fixture:1';
const key = Buffer.alloc(32, 23);
if (process.argv[2] === 'seal') {
  const envelope = sealAdsEnvelope(key, first, connection, purpose, synthetic);
  process.stdout.write(Buffer.from(JSON.stringify(envelope)).toString('hex'));
} else if (process.argv[2] === 'verify') {
  const value = readFileSync(0, 'utf8').trim();
  assert.match(value, /^(?:[0-9a-f]{2})+$/);
  const text = Buffer.from(value, 'hex').toString();
  assert.ok(!text.includes(synthetic));
  const envelope = JSON.parse(text);
  assert.equal(openAdsEnvelope(key, first, connection, purpose, envelope), synthetic);
  assert.throws(() => openAdsEnvelope(key, second, connection, purpose, envelope));
  assert.throws(() => openAdsEnvelope(Buffer.alloc(32, 24), first, connection, purpose, envelope));
} else {
  throw new Error('Expected seal or verify');
}
