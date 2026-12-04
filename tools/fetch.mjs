// Downloads the pinned AquaPlay release and refuses it unless the sha256 matches.
import { createHash } from 'node:crypto';
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';

const lock = JSON.parse(readFileSync('aquaplay.lock.json', 'utf8'));
const file = `vendor/AquaPlay-${lock.version}.wgt`;
const sha = (b) => createHash('sha256').update(b).digest('hex');

if (existsSync(file) && sha(readFileSync(file)) === lock.sha256) { console.log(`${file} ok (cached)`); process.exit(0); }
const res = await fetch(lock.url, { redirect: 'follow' });
if (!res.ok) throw new Error(`download failed: HTTP ${res.status}`);
const buf = Buffer.from(await res.arrayBuffer());
const got = sha(buf);
if (got !== lock.sha256) throw new Error(`sha256 mismatch for ${lock.url}\n  expected ${lock.sha256}\n  got      ${got}`);
mkdirSync('vendor', { recursive: true });
writeFileSync(file, buf);
console.log(`${file} verified (${(buf.length / 1024).toFixed(0)} KB)`);
