import { test } from 'node:test';
import assert from 'node:assert/strict';
import { KEPT } from '../aquaplay.ts';
import { installUpdateNotice, isNewer, settledVersion } from './updatenotice.ts';

const DAY = 24 * 60 * 60 * 1000;
const release = (tag: string, days: number) => JSON.stringify({ tag_name: tag, published_at: new Date(Date.now() - days * DAY).toISOString() });

test('versions are compared by number, not by letter', () => {
  assert.deepEqual([isNewer('1.0.61', '1.0.60'), isNewer('1.0.100', '1.0.60'), isNewer('1.1', '1.0.60')], [true, true, true]);
  assert.deepEqual([isNewer('1.0.60', '1.0.60'), isNewer('1.0.9', '1.0.60'), isNewer('1.0', '1.0.60')], [false, false, false]);
});

test('a release counts after three days', () => {
  assert.equal(settledVersion(release('v1.0.61', 4), Date.now()), '1.0.61');
  assert.equal(settledVersion(release('v1.0.61', 1), Date.now()), undefined);
  assert.equal(settledVersion('{}', Date.now()), undefined);
});

/** An app start with `kept` in the storage. Timers wait for `run`, which starts those of that delay. */
function start(kept: object, answer = release('v1.0.61', 5), hidden = false) {
  const store: Record<string, string> = { [KEPT.update]: JSON.stringify(kept) };
  const on: Record<string, () => void> = {}, timers: [() => unknown, number][] = [], shown: { textContent: string }[] = [];
  const asked: string[] = [];
  const document = {
    hidden, body: { appendChild: (e: { textContent: string }) => shown.push(e) },
    createElement: () => ({ style: {}, textContent: '', remove: () => shown.pop() }),
    addEventListener: (n: string, f: () => void) => { on[n] = f; }, removeEventListener: (n: string) => { delete on[n]; },
  };
  const win = {
    document, localStorage: { getItem: (k: string) => store[k], setItem: (k: string, v: string) => { store[k] = v; } },
    addEventListener: (n: string, f: () => void) => { on[n] = f; }, setTimeout: (f: () => unknown, ms: number) => timers.push([f, ms]),
  };
  installUpdateNotice(win as never, '1.0.60', async (url) => { asked.push(url); return { url, text: answer }; });
  on.load();
  const run = async (ms: number) => { for (const [f] of timers.filter((t) => t[1] === ms)) await f(); };
  return { run, shown, asked, document, on, state: () => JSON.parse(store[KEPT.update]) as { version?: string } };
}

test('a newer release is named for two seconds, at every start', async () => {
  const app = start({ version: '1.0.61', asked: Date.now() });
  await app.run(1500);
  assert.equal(app.shown[0].textContent, 'AquaPlay 1.0.61 is available');
  await app.run(2000);
  assert.equal(app.shown.length, 0);
  const again = start(app.state());
  await again.run(1500);
  assert.equal(again.shown.length, 1);
});

test('an app loaded ahead by the TV names it when it is opened', async () => {
  const app = start({ version: '1.0.61' }, undefined, true);
  await app.run(1500);
  assert.equal(app.shown.length, 0);
  app.document.hidden = false;
  app.on.visibilitychange();
  assert.equal(app.shown.length, 1);
});

test('GitHub is asked once a day, and our own version is no news', async () => {
  const app = start({ version: '1.0.60' });
  await app.run(1500);
  assert.equal(app.shown.length, 0);
  await app.run(20_000);
  await app.run(20_000);
  assert.deepEqual([app.asked.length, app.state().version], [1, '1.0.61']);
});
