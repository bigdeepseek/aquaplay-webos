import { test } from 'node:test';
import assert from 'node:assert/strict';
import { isUserClose, installExitMark } from './exitmark.ts';

test('a user exit is told apart from the TV killing the app', () => {
  const now = 1_000_000;
  assert.equal(isUserClose(false, 0, now), true, 'still visible (as on Samsung)');
  assert.equal(isUserClose(true, now - 500, now), true, 'hidden a moment ago: the webOS close animation');
  assert.equal(isUserClose(true, now - 10_000, now), false, 'long hidden: backgrounded, the detector decides');
  assert.equal(isUserClose(true, 0, now), false, 'hidden since before the bridge loaded');
});

function fakeWin() {
  const handlers = new Map<string, (() => void)[]>();
  const on = (map: Map<string, (() => void)[]>) => (ev: string, fn: () => void) => {
    map.set(ev, (map.get(ev) || []).concat(fn));
  };
  const doc = { hidden: false, addEventListener: on(handlers) };
  const win = {
    document: doc,
    addEventListener: on(handlers),
    Crash: { byes: [] as string[], bye(reason: string) { this.byes.push(reason); } },
  };
  const fire = (ev: string) => (handlers.get(ev) || []).forEach((fn) => fn());
  return { win, doc, fire };
}

test('pressing Exit on webOS ends as a clean close, not a close by the TV', () => {
  const { win, doc, fire } = fakeWin();
  installExitMark(win as never);
  doc.hidden = true; fire('visibilitychange');   // webOS hides the card...
  fire('pagehide'); fire('unload');              // ...and unloads right after
  assert.deepEqual(win.Crash.byes, ['closed', 'closed']);
});

test('an app killed after sitting in the background is left to the detector', async () => {
  const { win, doc, fire } = fakeWin();
  installExitMark(win as never);
  doc.hidden = true; fire('visibilitychange');
  const realNow = Date.now; Date.now = () => realNow() + 60_000;  // an hour later, in spirit
  try { fire('pagehide'); } finally { Date.now = realNow; }
  assert.deepEqual(win.Crash.byes, []);
});

test('no Crash object (or one without bye) never throws on unload', () => {
  const { win, fire } = fakeWin();
  (win as { Crash?: unknown }).Crash = undefined;
  installExitMark(win as never);
  fire('pagehide');
  (win as { Crash?: unknown }).Crash = {};
  fire('unload');
});
