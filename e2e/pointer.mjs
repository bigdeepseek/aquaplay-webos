// Does AquaPlay (TV mode on the bridge) react to pointer clicks and the wheel, as a Magic Remote sends them?
import { chromium } from 'playwright';
import { spawn } from 'node:child_process';
const srv = spawn('node', ['tools/serve.mjs'], { stdio: 'ignore', env: { ...process.env, HOST: '127.0.0.1' } });
await new Promise((r) => setTimeout(r, 600));
const b = await chromium.launch({ args: ['--autoplay-policy=no-user-gesture-required'] });
const ctx = await b.newContext({ viewport: { width: 1920, height: 1080 }, storageState: 'out/shots/smoke-state.json' });
const p = await ctx.newPage();
await p.goto('http://127.0.0.1:8080/index.html'); await p.waitForTimeout(2500);
const state = () => p.evaluate(() => ({ focused: (document.querySelector('.home-tile.focused, #channel-list .ch-row.focused .ch-name') || {}).textContent, mode: Player.mode, view: (document.querySelector('.view:not(.hidden)') || {}).id }));
console.log('start', JSON.stringify(await state()));
const box = await p.locator('.home-tile:visible').first().boundingBox(); if (box) { await p.mouse.click(box.x + box.width / 2, box.y + box.height / 2); await p.waitForTimeout(1500); }
console.log('after clicking the Live TV tile', JSON.stringify(await state()));
const rows = p.locator('#channel-list .ch-row:visible'); if (await rows.count() > 3) { const r = await rows.nth(3).boundingBox(); await p.mouse.click(r.x + 200, r.y + 30); await p.waitForTimeout(1500); }
console.log('after clicking channel row 4', JSON.stringify(await state()));
await p.mouse.move(400, 500); await p.mouse.wheel(0, 300); await p.waitForTimeout(800);
console.log('after wheel down', JSON.stringify(await state()));
await b.close(); srv.kill();
