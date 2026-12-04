// Builds dist/, the webOS app: AquaPlay's release files, byte-for-byte, plus
// the webOS bridge, appinfo.json and one changed line in index.html.
import { build } from 'esbuild';
import { createHash } from 'node:crypto';
import { copyFileSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { dirname } from 'node:path';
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

await build({
  entryPoints: ['src/bridge/index.ts'], outfile: 'dist/webos/bridge.js', bundle: true, format: 'iife',
  target: ['chrome79'], minify: !dev, sourcemap: dev ? 'inline' : false, legalComments: 'none', logLevel: 'warning',
  define: { __APP_ID__: JSON.stringify(appinfo.id), __AQUAPLAY_VERSION__: JSON.stringify(lock.version) },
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
const IDS = ['stage', 'video-layer', 'prog-info', 'pi-title', 'pi-desc', 'osd', 'osd-name', 'osd-desc', 'epg-panel', 'epg-desc', 'channel-list', 'pm-desc', 'pm-now', 'pm-name', 'pm-logo'];
const CODE = ['factoryReset=', 'resetSettings=', 'refreshPlaylist=', 'nowNext=', 'episode=', 'playingChannel=', 'isFullscreen=', 'webapis.avplay', 'AQUAPLAY_UPDATE', 'epg-row', 'ch-row', 'ch-what', 'playing-full', 'pi-next', 'pi-meta', 'Crash=', 'bye='];
const appJs = readFileSync('dist/js/app-b.js', 'utf8') + readFileSync('dist/css/app.css', 'utf8') + readFileSync('dist/js/crash.js', 'utf8');
const missing = IDS.filter((id) => !html.includes(`id="${id}"`)).map((id) => '#' + id).concat(CODE.filter((c) => !appJs.includes(c)));
if (missing.length) throw new Error(`AquaPlay ${lock.version} changed what the bridge uses: ${missing.join(', ')}; review src/bridge and src/extras before shipping`);

copyFileSync('AquaPlay-LICENSE.txt', 'dist/LICENSE-AquaPlay.txt');
appinfo.version = lock.version; // the TV shows AquaPlay's own version
writeFileSync('dist/appinfo.json', JSON.stringify(appinfo, null, 2) + '\n');
console.log(`built dist/: AquaPlay ${lock.version} + webOS bridge ${pkg.version}${dev ? ' (dev)' : ''}`);
