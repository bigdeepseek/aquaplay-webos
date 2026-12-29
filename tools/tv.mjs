// Talks to a rooted LG TV (Homebrew Channel / RootMyTV root shell on telnet :23)
// with Node's stdlib only. Usage: node tools/tv.mjs <ip> install|launch|close|logs|shell-cmd '<cmd>'
import net from 'node:net';
import { createHash } from 'node:crypto';
import { mkdirSync, readFileSync, readdirSync, writeFileSync } from 'node:fs';

const [ip, sub = 'install', ...rest] = process.argv.slice(2);
if (!ip) { console.error('usage: tv.mjs <ip> install|launch|close|logs|shell-cmd <cmd>'); process.exit(2); }
const APP_ID = JSON.parse(readFileSync('appinfo.json', 'utf8')).id;
const IAC = 255, DONT = 254, DO = 253, WONT = 252, WILL = 251, SB = 250, SE = 240;

class Telnet {
  constructor(sock) { this.sock = sock; this.buf = ''; this.waiters = []; this.stream = null;
    sock.on('data', (d) => this.onData(d)); }
  static connect(host) {
    return new Promise((res, rej) => {
      const s = net.connect({ host, port: 23, timeout: 10000 }, () => res(new Telnet(s)));
      s.on('error', rej); s.on('timeout', () => rej(new Error(`telnet ${host}:23 timed out; is the TV on and rooted with telnet enabled?`)));
    });
  }
  onData(d) {
    const out = [];
    for (let i = 0; i < d.length; i++) {
      if (d[i] !== IAC) { out.push(d[i]); continue; }
      const cmd = d[++i];
      if (cmd === DO || cmd === DONT) this.sock.write(Buffer.from([IAC, WONT, d[++i]]));
      else if (cmd === WILL || cmd === WONT) this.sock.write(Buffer.from([IAC, cmd === WILL ? DONT : DONT, d[++i]]));
      else if (cmd === SB) { while (i < d.length && !(d[i] === IAC && d[i + 1] === SE)) i++; i++; }
      else if (cmd === IAC) out.push(IAC);
    }
    const text = Buffer.from(out).toString('utf8');
    if (this.stream) this.stream(text);
    this.buf += text;
    this.waiters = this.waiters.filter((w) => !w(this.buf));
  }
  waitFor(re, ms = 15000) {
    return new Promise((res, rej) => {
      const t = setTimeout(() => rej(new Error(`timeout waiting for ${re}`)), ms);
      const check = (b) => { const m = b.match(re); if (!m) return false; clearTimeout(t); this.buf = b.slice(m.index + m[0].length); res(m); return true; };
      if (!check(this.buf)) this.waiters.push(check);
    });
  }
  // Runs a command; markers are split in the echoed input so only real output matches.
  async run(cmd, ms = 30000) {
    const id = Math.random().toString(36).slice(2, 8);
    this.sock.write(`echo "@@S""${id}@@"; ${cmd}; echo "@@E""${id}@@$?"\n`);
    const m = await this.waitFor(new RegExp(`@@S${id}@@\\r?\\n([\\s\\S]*?)@@E${id}@@(\\d+)`), ms);
    return { out: m[1].replace(/\r/g, '').trimEnd(), code: Number(m[2]) };
  }
  close() { this.sock.end(); this.sock.destroy(); }
}

// Chrome DevTools Protocol on the TV's web inspector (port 9998): run JS in the
// app and press remote keys as real input events.
async function cdp(fn) {
  const list = await (await fetch(`http://${ip}:9998/json/list`)).json();
  const page = list.find((p) => p.description === APP_ID);
  if (!page) throw new Error(`${APP_ID} is not running`);
  const ws = new WebSocket(page.webSocketDebuggerUrl);
  await new Promise((r, j) => { ws.onopen = r; ws.onerror = () => j(new Error('inspector connection failed')); });
  let id = 0; const wait = new Map();
  ws.onmessage = (m) => { const d = JSON.parse(m.data); if (wait.has(d.id)) { wait.get(d.id)(d); wait.delete(d.id); } };
  const send = (method, params = {}) => new Promise((r) => { const i = ++id; wait.set(i, r); ws.send(JSON.stringify({ id: i, method, params })); });
  const ms = Number(process.env.TV_EVAL_MS || 45000);
  let timer; const limit = new Promise((_, j) => { timer = setTimeout(() => j(new Error(`inspector did not answer within ${ms / 1000} s`)), ms); });
  try { return await Promise.race([fn(send), limit]); } finally { clearTimeout(timer); ws.close(); }
}
const KEYS = { up: 38, down: 40, left: 37, right: 39, ok: 13, back: 461, red: 403, green: 404, yellow: 405, blue: 406, chup: 33, chdown: 34, play: 415, pause: 19, stop: 413, rew: 412, ff: 417, info: 457, d0: 48, d1: 49, d2: 50, d3: 51, d4: 52, d5: 53, d6: 54, d7: 55, d8: 56, d9: 57 };
async function evalJs(send, expr) {
  const r = await send('Runtime.evaluate', { expression: expr, returnByValue: true, awaitPromise: true });
  return r.result?.exceptionDetails ? 'ERR ' + r.result.exceptionDetails.exception?.description : r.result?.result?.value;
}

const luna = (uri, payload) => `luna-send -n 1 -w 20000 ${uri} '${JSON.stringify(payload)}'`;

async function inspector() {
  if (sub === 'eval') return console.log(JSON.stringify(await cdp((send) => evalJs(send, rest.join(' '))), null, 1));
  return cdp(async (send) => {
    for (const step of rest.join(' ').split(/\s+/).filter(Boolean)) {
      const [k, arg] = step.split(':');
      if (k === 'wait') { await new Promise((r) => setTimeout(r, Number(arg))); continue; }
      if (k === 'type') { await send('Input.insertText', { text: decodeURIComponent(arg) }); continue; }
      const code = KEYS[k]; if (!code) throw new Error('unknown key ' + k);
      const hold = k === 'hold' ? 0 : 0; void hold;
      for (let i = 0; i < Number(arg || 1); i++) {
        await send('Input.dispatchKeyEvent', { type: 'rawKeyDown', windowsVirtualKeyCode: code, nativeVirtualKeyCode: code });
        await send('Input.dispatchKeyEvent', { type: 'keyUp', windowsVirtualKeyCode: code, nativeVirtualKeyCode: code });
        await new Promise((r) => setTimeout(r, 400));
      }
    }
    console.log('keys sent');
  });
}

async function main() {
  if (sub === 'eval' || sub === 'keys') return inspector();
  const t = await Telnet.connect(ip);
  await new Promise((r) => setTimeout(r, 800));
  await t.run('stty -echo 2>/dev/null; export PS1="# "');
  const who = await t.run('id -u');
  if (who.out.trim() !== '0') console.warn(`! telnet shell is uid ${who.out.trim()}, not root; install may fail`);

  if (sub === 'install') {
    const file = readdirSync('out').filter((f) => f.startsWith(APP_ID) && f.endsWith('.ipk')).sort().pop();
    if (!file) throw new Error('no .ipk in out/; run node tools/ipk.mjs');
    const ipk = readFileSync(`out/${file}`);
    const md5 = createHash('md5').update(ipk).digest('hex');
    const b64 = ipk.toString('base64').match(/.{1,4000}/g);
    console.log(`pushing ${file} (${(ipk.length / 1024).toFixed(0)} KB) over telnet`);
    await t.run('rm -f /tmp/aqp.b64 /tmp/aqp.ipk');
    for (let i = 0; i < b64.length; i++) {
      await t.run(`printf '%s' '${b64[i]}' >> /tmp/aqp.b64`);
      if (i % 10 === 0) process.stdout.write(`\r  ${Math.round((i / b64.length) * 100)}%`);
    }
    process.stdout.write('\r  100%\n');
    const dec = await t.run('(base64 -d /tmp/aqp.b64 || openssl base64 -d -A -in /tmp/aqp.b64) > /tmp/aqp.ipk 2>/dev/null; md5sum /tmp/aqp.ipk');
    if (!dec.out.includes(md5)) throw new Error(`checksum mismatch on TV: ${dec.out}`);
    console.log('checksum ok, installing (appInstallService/dev/install)');
    await t.run(luna('luna://com.webos.applicationManager/closeByAppId', { id: APP_ID }));
    const inst = await t.run(luna('luna://com.webos.appInstallService/dev/install', { id: 'com.ares.defaultName', ipkUrl: '/tmp/aqp.ipk', subscribe: true }));
    if (!inst.out.includes('"returnValue":true')) throw new Error(`install refused: ${inst.out}`);
    // Done when the TV's copy of the bridge is the one just built.
    const want = createHash('md5').update(readFileSync('dist/webos/bridge.js')).digest('hex');
    const installed = `/media/developer/apps/usr/palm/applications/${APP_ID}/webos/bridge.js`;
    for (let i = 0; i < 60; i++) {
      await new Promise((r) => setTimeout(r, 1000));
      const info = await t.run(`md5sum ${installed} 2>/dev/null`);
      if (info.out.includes(want)) {
        await t.run('rm -f /tmp/aqp.b64 /tmp/aqp.ipk');
        console.log(`✓ installed ${APP_ID}`);
        // webOS is still swapping the app for a moment; a launch sent too early is accepted but shows nothing.
        const running = async () => { try { const l = await (await fetch(`http://${ip}:9998/json/list`, { signal: AbortSignal.timeout(3000) })).json(); return l.some((p) => p.description === APP_ID); } catch { return false; } };
        for (let attempt = 1; attempt <= 3; attempt++) {
          await new Promise((r) => setTimeout(r, 2500));
          await t.run(luna('luna://com.webos.applicationManager/launch', { id: APP_ID }));
          for (let k = 0; k < 8; k++) { await new Promise((r) => setTimeout(r, 1000)); if (await running()) { console.log('✓ launched'); return t.close(); } }
          console.log(`  launch attempt ${attempt} showed nothing, retrying`);
        }
        console.log('! installed, but the app did not come up; open it from the launcher');
        return t.close();
      }
    }
    throw new Error('install did not finish within 60 s');
  }
  if (sub === 'shot') {
    const name = rest[0] || new Date().toISOString().replace(/[:.]/g, '-');
    const cap = await t.run(luna('luna://com.webos.service.capture/executeOneShot', { path: '/tmp/aqp-shot.jpg', method: 'DISPLAY', width: 1920, height: 1080, format: 'JPG' }));
    if (!cap.out.includes('"returnValue":true')) throw new Error('capture failed: ' + cap.out);
    const b = await t.run('base64 /tmp/aqp-shot.jpg | tr -d "\\n"; rm -f /tmp/aqp-shot.jpg', 60000);
    mkdirSync('out/tv', { recursive: true });
    writeFileSync(`out/tv/${name}.jpg`, Buffer.from(b.out.trim(), 'base64'));
    console.log(`out/tv/${name}.jpg`);
    return t.close();
  }
  if (sub === 'launch') console.log((await t.run(luna('luna://com.webos.applicationManager/launch', { id: APP_ID }))).out);
  else if (sub === 'close') console.log((await t.run(luna('luna://com.webos.applicationManager/closeByAppId', { id: APP_ID }))).out);
  else if (sub === 'remove') console.log((await t.run(luna('luna://com.webos.appInstallService/dev/remove', { id: APP_ID }), 60000)).out);
  else if (sub === 'shell-cmd') { const r = await t.run(rest.join(' '), 120000); console.log(r.out); process.exitCode = r.code; }
  else if (sub === 'logs') {
    console.log('streaming TV log lines for the app (Ctrl+C to stop)...');
    t.stream = (s) => process.stdout.write(s);
    t.sock.write(`tail -F /var/log/messages 2>/dev/null | grep -i --line-buffered -E "${APP_ID}|aquaplay"\n`);
    return;
  } else throw new Error(`unknown command ${sub}`);
  t.close();
}
main().catch((e) => { console.error('✗', e.message); process.exit(1); });
