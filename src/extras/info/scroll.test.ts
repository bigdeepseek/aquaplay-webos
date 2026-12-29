import assert from 'node:assert/strict';
import { test, type TestContext } from 'node:test';
import { Glide, readingTime } from './scroll.ts';

const TEXT = 'word '.repeat(300);     // 1500 letters: 100 s to read
/** A box without a browser: 1000 px of text in 200 px, so 10 px a second and a wait of 8 s at most. */
function setup(t: TestContext, speed?: string, height = 1000) {
  t.mock.timers.enable({ apis: ['setTimeout'] });
  let top = 0; const heard: (() => void)[] = [];
  const box = { scrollHeight: height, clientHeight: 200, isConnected: true, addEventListener: (_: string, f: () => void) => heard.push(f),
    get scrollTop() { return top; }, set scrollTop(y: number) { top = Math.max(0, Math.min(height - 200, y)); heard.forEach((f) => f()); } };
  const settings = { descScroll: speed };
  Object.assign(globalThis, { window: { setTimeout, clearTimeout, Store: { settings: () => settings } } });
  return { box, settings, before: (y: number) => { top = y; }, glide: new Glide(box as unknown as HTMLElement), pass: (s: number) => { for (let i = 0; i < s * 20; i++) t.mock.timers.tick(50); } };
}
const near = (got: number, want: number) => assert.ok(Math.abs(got - want) <= want * 0.05 + 1, `${got} is not about ${want}`);

test('reading time follows the script, not only the length', () => {
  assert.equal(readingTime('a'.repeat(150)), 10);
  assert.equal(readingTime('\u7af9'.repeat(60)), 10);
  assert.equal(readingTime('\ucd98'.repeat(100)), 10);
});

test('a long text waits, moves at reading pace, waits at its end and starts again', (t) => {
  const { box, glide, pass } = setup(t);
  glide.run(TEXT);
  pass(7.5); assert.equal(box.scrollTop, 0, 'time to read the first lines');
  pass(20.5); near(box.scrollTop, 200);
  pass(63); assert.ok(box.scrollTop >= 798, 'the end');
  pass(4); assert.ok(box.scrollTop >= 798, 'time to read the last lines');
  pass(6); assert.equal(box.scrollTop, 0, 'and again');
  pass(15); assert.ok(box.scrollTop > 0);
});

test('whoever scrolls it holds it, then it goes on from there', (t) => {
  const { box, glide, pass } = setup(t);
  glide.run(TEXT); pass(20);
  box.scrollTop = 500; pass(7.5); assert.equal(box.scrollTop, 500);
  pass(10.5); near(box.scrollTop, 600);
});

test('a press between two steps, before its event arrives, holds it too', (t) => {
  const { box, before, glide, pass } = setup(t);
  glide.run(TEXT); pass(20);
  before(500); pass(7.5); assert.equal(box.scrollTop, 500);
});

test("AquaPlay's own setting decides the speed, also while it moves", (t) => {
  const { box, settings, glide, pass } = setup(t, 'off');
  glide.run(TEXT); pass(60); assert.equal(box.scrollTop, 0, 'off');
  settings.descScroll = 'fast'; pass(30); const fast = box.scrollTop; assert.ok(fast > 0);
  settings.descScroll = 'slow'; pass(10); assert.ok(box.scrollTop - fast < 75, 'slower');
  settings.descScroll = 'off'; pass(1); const at = box.scrollTop; pass(30); assert.equal(box.scrollTop, at);
});

test('what fits, is gone or no longer in use stays still; a new text starts at its top', (t) => {
  const fits = setup(t, undefined, 200); fits.glide.run(TEXT); fits.pass(30); assert.equal(fits.box.scrollTop, 0);
  t.mock.timers.reset();
  const { box, glide, pass } = setup(t);
  glide.run(TEXT); pass(20); assert.ok(box.scrollTop > 0);
  glide.run(TEXT + 'new'); assert.equal(box.scrollTop, 0);
  pass(20); glide.run(null); pass(30); assert.equal(box.scrollTop, 0);
  glide.run(TEXT); pass(20); const at = box.scrollTop; box.isConnected = false; pass(30); assert.ok(box.scrollTop - at <= 1);
});
