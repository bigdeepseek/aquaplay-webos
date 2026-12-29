// Records a 20 s VP8 WebM test pattern in Chromium (no ffmpeg needed) for the mock provider.
import { chromium } from 'playwright';
import { mkdirSync, writeFileSync } from 'node:fs';
const browser = await chromium.launch();
const page = await browser.newPage();
const b64 = await page.evaluate(() => new Promise((res) => {
  const c = document.createElement('canvas'); c.width = 1280; c.height = 720;
  const g = c.getContext('2d'); const t0 = performance.now();
  const draw = () => {
    const t = (performance.now() - t0) / 1000;
    const grd = g.createLinearGradient(0, 0, 1280, 720); grd.addColorStop(0, '#0b2a5b'); grd.addColorStop(1, '#3a1157');
    g.fillStyle = grd; g.fillRect(0, 0, 1280, 720);
    ['#e53935', '#43a047', '#1e88e5', '#fdd835', '#8e24aa', '#00acc1'].forEach((col, i) => { g.fillStyle = col; g.fillRect(140 + i * 170, 120, 150, 260); });
    g.fillStyle = '#fff'; g.font = 'bold 72px sans-serif'; g.textAlign = 'center';
    g.fillText('TEST STREAM  ' + t.toFixed(1) + 's', 640, 520);
    g.beginPath(); g.arc(640 + Math.sin(t * 2) * 420, 640, 30, 0, 7); g.fill();
    if (t < 20) requestAnimationFrame(draw);
  };
  draw();
  const rec = new MediaRecorder(c.captureStream(30), { mimeType: 'video/webm;codecs=vp8', videoBitsPerSecond: 1500000 });
  const parts = []; rec.ondataavailable = (e) => parts.push(e.data);
  rec.onstop = async () => { const buf = await new Blob(parts).arrayBuffer(); let s = ''; const u = new Uint8Array(buf); for (let i = 0; i < u.length; i += 8192) s += String.fromCharCode.apply(null, u.subarray(i, i + 8192)); res(btoa(s)); };
  rec.start(500); setTimeout(() => rec.stop(), 20000);
}));
mkdirSync('out/media', { recursive: true });
writeFileSync('out/media/test.webm', Buffer.from(b64, 'base64'));
console.log('out/media/test.webm', Buffer.from(b64, 'base64').length, 'bytes');
await browser.close();
