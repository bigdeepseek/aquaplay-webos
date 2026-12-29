// Is there a newer AquaPlay (Samsung) release than the one pinned in aquaplay.lock.json?
// usage: node tools/update-check.mjs [--apply]   (--apply rewrites the pin; then fetch, test and build again)
import { createHash } from 'node:crypto';
import { readFileSync, writeFileSync } from 'node:fs';

const lock = JSON.parse(readFileSync('aquaplay.lock.json', 'utf8'));
const res = await fetch('https://api.github.com/repos/AquaPlayIPTV/aquaplay-samsung/releases/latest', { headers: { 'User-Agent': 'aquaplay-webos-update-check', Accept: 'application/vnd.github+json' } });
if (!res.ok) throw new Error(`GitHub: HTTP ${res.status}`);
const rel = await res.json();
const version = String(rel.tag_name || '').replace(/^v/, '');
const asset = (rel.assets || []).find((a) => /\.wgt$/.test(a.name));
const newer = (a, b) => { const x = a.split('.').map(Number), y = b.split('.').map(Number); for (let i = 0; i < Math.max(x.length, y.length); i++) if ((x[i] || 0) !== (y[i] || 0)) return (x[i] || 0) > (y[i] || 0); return false; };

console.log(`pinned:  ${lock.version}\nlatest:  ${version} (${rel.published_at || '?'})`);
if (!asset || !newer(version, lock.version)) { console.log('✓ up to date'); process.exit(0); }
console.log(`\nWhat changed (from the release notes):\n${String(rel.body || '').split('\n').slice(0, 25).join('\n')}\n`);
const buf = Buffer.from(await (await fetch(asset.browser_download_url)).arrayBuffer());
const sha256 = createHash('sha256').update(buf).digest('hex');
console.log(`new .wgt: ${asset.browser_download_url}\nsha256:   ${sha256}`);
if (process.argv.includes('--apply')) {
  writeFileSync('aquaplay.lock.json', JSON.stringify({ ...lock, version, url: asset.browser_download_url, sha256 }, null, 2) + '\n');
  console.log('\n✓ aquaplay.lock.json updated; now: node tools/fetch.mjs, npm test, build, pack, install');
} else console.log('\nrun with --apply to pin it');
