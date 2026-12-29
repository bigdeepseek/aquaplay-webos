// Drives the packaged app in Chromium like a webOS remote and saves screenshots.
// usage: node e2e/drive.mjs <name> "<steps>"   steps: key names / wait:ms / type:text / shot:label
import { chromium } from 'playwright';
import { spawn } from 'node:child_process';
import { mkdirSync, writeFileSync } from 'node:fs';

const [name = 'run', steps = ''] = process.argv.slice(2);
const KEYS = { up: 38, down: 40, left: 37, right: 39, ok: 13, back: 461, red: 403, green: 404, yellow: 405, blue: 406, chup: 33, chdown: 34, play: 415, pause: 19, info: 457 };
mkdirSync('out/shots', { recursive: true });

const srv = spawn('node', ['tools/serve.mjs'], { stdio: 'inherit', env: { ...process.env, HOST: '127.0.0.1' } });
await new Promise((r) => setTimeout(r, 600));
// webOS runs apps from file:// with cross-origin access allowed (no CORS); emulate that.
const browser = await chromium.launch({ args: ['--autoplay-policy=no-user-gesture-required', '--disable-web-security'] });
const ctx = await browser.newContext({ viewport: { width: 1920, height: 1080 }, storageState: process.env.STATE || undefined,
  userAgent: 'Mozilla/5.0 (Web0S; Linux/SmartTV) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/79.0.3945.79 Safari/537.36 WebAppManager' });
const page = await ctx.newPage();
const log = [];
page.on('console', (m) => log.push(`[${m.type()}] ${m.text()}`));
page.on('pageerror', (e) => log.push(`[pageerror] ${e.message}`));
await page.goto('http://127.0.0.1:8080/index.html');
await page.waitForTimeout(2500);

// webOS remote: real keydown/keyup with the webOS keyCode
async function press(k, hold = 0) {
  const code = KEYS[k];
  await page.evaluate(([c, h]) => new Promise((res) => {
    const fire = (type) => { const e = new KeyboardEvent(type, { bubbles: true, cancelable: true }); Object.defineProperty(e, 'keyCode', { get: () => c }); Object.defineProperty(e, 'which', { get: () => c }); (document.activeElement || document.body).dispatchEvent(e); };
    fire('keydown'); setTimeout(() => { fire('keyup'); res(); }, h);
  }), [code, hold]);
  await page.waitForTimeout(350);
}
let n = 0;
for (const s of steps.split(/\s+/).filter(Boolean)) {
  const i = s.indexOf(':'); const cmd = i < 0 ? s : s.slice(0, i), arg = i < 0 ? '' : s.slice(i + 1);
  if (cmd === 'wait') await page.waitForTimeout(Number(arg));
  else if (cmd === 'type') { await page.keyboard.type(decodeURIComponent(arg)); await page.waitForTimeout(200); }
  else if (cmd === 'shot') await page.screenshot({ path: `out/shots/${name}-${String(++n).padStart(2, '0')}-${arg}.png` });
  else if (cmd === 'hold') await press(arg, 1200);
  else if (cmd === 'eval') log.push('[eval] ' + JSON.stringify(await page.evaluate(decodeURIComponent(arg))));
  else if (KEYS[cmd]) { const times = Number(arg || 1); for (let i = 0; i < times; i++) await press(cmd); }
  else throw new Error('unknown step ' + s);
}
await page.screenshot({ path: `out/shots/${name}-final.png` });
await ctx.storageState({ path: `out/shots/${name}-state.json` });
await page.evaluate(() => { try { (window).Crash.bye('exit'); } catch {} }); // AquaPlay's own clean-exit mark
await page.close({ runBeforeUnload: true });

writeFileSync(`out/shots/${name}-console.txt`, log.join('\n'));
console.log(log.filter((l) => /error|bridge|avplay/i.test(l)).slice(-30).join('\n'));
await browser.close(); srv.kill();
const errors = log.filter((l) => l.startsWith('[pageerror]'));
for (const c of (process.env.EXPECT || '').split(';').filter(Boolean)) {
  if (!log.some((l) => l.includes(c))) errors.push(`expected log line not seen: ${c}`);
}
if (errors.length) { console.error('FAIL\n' + errors.join('\n')); process.exit(1); }
console.log(`PASS ${name}`);
