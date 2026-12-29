import { test } from 'node:test';
import assert from 'node:assert/strict';
import { safe, say, whenReady, wrap } from './aquaplay.ts';
import { installPointer } from './bridge/pointer.ts';

test('a function of AquaPlay is wrapped once, keeps its arguments and answer, and a missing one is reported', () => {
  const app = { refresh: (part?: string) => 'did ' + part } as { refresh?: (part?: string) => string; gone?: () => void };
  let before = 0;
  const around = (original: (part?: string) => string) => (part?: string) => { before++; return original(part); };
  assert.ok(wrap(app, 'refresh', around) && wrap(app, 'refresh', around));
  assert.equal(app.refresh!('guide'), 'did guide');
  assert.equal(before, 1);
  assert.equal(wrap(app, 'gone', (f) => f), false);
  assert.equal(wrap(undefined as typeof app | undefined, 'gone', (f) => f), false);
});

test('texts: AquaPlay translates, English until it can, and values are filled in either way', () => {
  assert.equal(say({ T: () => 'noch {n} Min.' }, '{n} min left', { n: 5 }), 'noch 5 Min.');
  assert.equal(say({}, '{n} min left', { n: 5 }), '5 min left');
  assert.equal(say({ T: () => { throw new Error('not ready'); } }, 'Next'), 'Next');
  assert.equal(safe(() => { throw new Error('x'); }), undefined);
});

test("Magic Remote: AquaPlay's pointer mode goes on before AquaPlay starts; the info card keeps the pointer to itself", () => {
  const on: Record<string, (e: unknown) => void> = {}, win = { U: { noPointer: true }, document: { readyState: 'loading', addEventListener: (t: string, f: (e: unknown) => void) => { on[t] = f; } } };
  let card = false;
  installPointer(win as never, () => card);
  assert.equal(win.U.noPointer, true);
  on.DOMContentLoaded({});
  assert.equal(win.U.noPointer, false);
  const real = globalThis.Element; class Item { inCard: boolean; constructor(inCard: boolean) { this.inCard = inCard; } closest() { return this.inCard; } }
  globalThis.Element = Item as never;
  try {
    const stopped = (inCard: boolean) => { let s = false; on.click({ target: new Item(inCard), stopImmediatePropagation() { s = true; } }); return s; };
    assert.equal(stopped(false), false);
    card = true;
    assert.equal(stopped(false), true); assert.equal(stopped(true), false);
  } finally { globalThis.Element = real; }
  whenReady({ document: { readyState: 'complete' } } as never, () => { card = false; });
  assert.equal(card, false, 'already loaded: at once');
});
