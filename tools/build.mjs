// Builds dist/, the webOS app: AquaPlay's release files, byte-for-byte, plus
// the webOS bridge, appinfo.json and one changed line in index.html.
import { build } from 'esbuild';
import { createHash } from 'node:crypto';
import { copyFileSync, existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { dirname } from 'node:path';
import { CONTRACT } from '../src/aquaplay.ts';
import { SURFACE_IDS, SURFACES } from '../src/extras/info/surfaces.ts';
import { EMPTY_GUIDE_IDS } from '../src/bridge/emptyguide.ts';
import { readZip } from './zip.mjs';

const dev = process.argv.includes('--dev');
const pkg = JSON.parse(readFileSync('package.json', 'utf8'));
const lock = JSON.parse(readFileSync('aquaplay.lock.json', 'utf8'));
const appinfo = JSON.parse(readFileSync('appinfo.json', 'utf8'));

const wgt = readFileSync(`vendor/AquaPlay-${lock.version}.wgt`);
if (createHash('sha256').update(wgt).digest('hex') !== lock.sha256) throw new Error('vendor .wgt does not match aquaplay.lock.json; run node tools/fetch.mjs');

rmSync('dist', { recursive: true, force: true });
const SKIP = new Set(['config.xml', 'author-signature.xml', 'signature1.xml']); // Tizen-only metadata
for (const [name, data] of readZip(wgt)) {
  if (SKIP.has(name)) continue;
  mkdirSync(dirname(`dist/${name}`), { recursive: true });
  writeFileSync(`dist/${name}`, data);
}

const words = existsSync('local/words.json') ? readFileSync('local/words.json', 'utf8') : '{}';   // your own additions to src/languages.ts
await build({
  entryPoints: ['src/bridge/index.ts'], outfile: 'dist/webos/bridge.js', bundle: true, format: 'iife',
  target: ['chrome79'], minify: !dev, sourcemap: dev ? 'inline' : false, legalComments: 'none', logLevel: 'warning',
  define: { __APP_ID__: JSON.stringify(appinfo.id), __AQUAPLAY_VERSION__: JSON.stringify(lock.version), __MORE_WORDS__: JSON.stringify(JSON.parse(words)), __UPDATE_NOTICE__: String(process.env.UPDATE_NOTICE === '1') },
});

// The one change to AquaPlay's files: Samsung's webapis.js loader becomes the
// bridge, moved to the top of <head> so it runs before boot.js.
const TIZEN_TAG = '<script type="text/javascript" src="$WEBAPIS/webapis/webapis.js"></script>';
let html = readFileSync('dist/index.html', 'utf8');
if (!html.includes(TIZEN_TAG)) throw new Error('index.html layout changed in this AquaPlay release; review the port');
html = html.replace(TIZEN_TAG, '').replace('<meta charset="utf-8">', '<meta charset="utf-8">\n<script src="webos/bridge.js"></script>');
writeFileSync('dist/index.html', html);

// The AquaPlay contract the bridge relies on. A new release that renames any of these
// stops the build with a clear list, instead of a feature quietly breaking on the TV.
const appJs = readFileSync('dist/js/app-b.js', 'utf8') + readFileSync('dist/css/app.css', 'utf8') + readFileSync('dist/js/crash.js', 'utf8');
const missing = SURFACE_IDS.concat('video-layer', 'ctxmenu', EMPTY_GUIDE_IDS).filter((id) => !html.includes(`id="${id}"`)).map((id) => '#' + id).concat(CONTRACT.filter((c) => !appJs.includes(c)));
if (missing.length) throw new Error(`AquaPlay ${lock.version} changed what the bridge uses: ${missing.join(', ')}; review src/bridge and src/extras before shipping`);

// Every description in the page is either in the table of src/extras/info/surfaces.ts or known not to be one,
// so a view added by a new release cannot be left without its "Show more".
const NOT_PROGRAMMES = ['confirm-desc', 'picker-desc'];
const unknown = [...html.matchAll(/id="([\w-]*(?:desc|plot|story|overview|synopsis|-d-text))"/g)].map((m) => m[1]).filter((id) => !SURFACES.some((s) => s.desc === id) && !NOT_PROGRAMMES.includes(id));
if (unknown.length) throw new Error(`AquaPlay ${lock.version} shows descriptions we do not handle: ${unknown.join(', ')}; add them to src/extras/info/surfaces.ts`);

// The descriptions AquaPlay scrolls by itself are marked in the same table: two scrollers on one text would fight.
const own = JSON.parse((/\[(?:"[\w-]+",)*"epg-desc"(?:,"[\w-]+")*\]/.exec(appJs) || ['[]'])[0]).sort().join();
const marked = SURFACES.filter((s) => s.moves).map((s) => s.desc).sort().join();
if (own !== marked) throw new Error(`AquaPlay ${lock.version} scrolls other descriptions itself (${own || 'none found'}) than marked in src/extras/info/surfaces.ts (${marked})`);

// Every player function AquaPlay calls exists in the bridge's player.
const player = readFileSync('src/bridge/avplay.ts', 'utf8');
const uncalled = [...new Set([...appJs.matchAll(/avplay\.(\w+)\(/g)].map((m) => m[1]))].filter((name) => !player.includes(`  ${name}(`));
if (uncalled.length) throw new Error(`AquaPlay ${lock.version} calls player functions the bridge lacks: ${uncalled.join(', ')}; add them to src/bridge/avplay.ts`);

copyFileSync('AquaPlay-LICENSE.txt', 'dist/LICENSE-AquaPlay.txt');
appinfo.version = lock.version; // the TV shows AquaPlay's own version
writeFileSync('dist/appinfo.json', JSON.stringify(appinfo, null, 2) + '\n');
console.log(`built dist/: AquaPlay ${lock.version} + webOS bridge ${pkg.version}${dev ? ' (dev)' : ''}`);
