import { test } from 'node:test';
import assert from 'node:assert/strict';
import { KEY } from '../../bridge/keys.ts';
import { onInfoHeld, onKey, type Button, type Step, type View } from './flow.ts';

const BOOL = [false, true], STEPS: Step[] = ['small', 'big', 'card', 'detail'];
const ALL: View[] = STEPS.flatMap((step) => BOOL.flatMap((full) => (['more', 'less', ''] as Button[]).flatMap((button) => BOOL.flatMap((loaded) => BOOL.map((many) => ({ step, full, button, loaded, many }))))));
const view = (v: Partial<View>): View => ({ step: 'small', full: false, button: '', loaded: true, many: false, ...v });

test('Back goes one step back, from every state, and always gets out', () => {
  for (const code of [KEY.back, KEY.tizenBack, KEY.esc]) for (const v of ALL) {
    let step: string = v.step, n = 0;
    while (step !== 'close') { step = onKey(code, { ...v, step: step as Step }); assert.ok(++n <= 4, JSON.stringify(v)); }
  }
  assert.equal(onKey(KEY.back, view({ step: 'big', full: true })), 'close', "AquaPlay's own panel is the small step there");
});

test('OK does what the button says, and closes when there is none; it never goes online', () => {
  for (const v of ALL) {
    const a = onKey(KEY.ok, v);
    assert.ok(!['search', 'refresh'].includes(a), JSON.stringify(v));
    if (!v.button) assert.equal(a, 'close', JSON.stringify(v));
    else if (v.step === 'card' && !v.loaded) assert.equal(a, 'none', 'still searching');
  }
  assert.equal(onKey(KEY.ok, view({ button: 'more' })), 'big');
  assert.equal(onKey(KEY.ok, view({ step: 'big', button: 'less' })), 'small');
  assert.equal(onKey(KEY.ok, view({ step: 'card', button: 'more' })), 'detail');
  assert.equal(onKey(KEY.ok, view({ step: 'detail', button: 'less' })), 'card');
});

test('Info goes round: small, big, card, its full text when there is more, small', () => {
  assert.equal(onKey(KEY.info, view({})), 'big');
  assert.equal(onKey(KEY.info, view({ step: 'big' })), 'search');
  for (const v of ALL) if (onKey(KEY.info, v) === 'search') assert.equal(v.step, 'big', 'only from the big panel');
  assert.equal(onKey(KEY.info, view({ step: 'card', button: 'more' })), 'detail');
  assert.equal(onKey(KEY.info, view({ step: 'card' })), 'small');
  assert.equal(onKey(KEY.info, view({ step: 'detail', button: 'less' })), 'small');
});

test('the small panel lets other keys do their job, the bigger views keep them', () => {
  for (const v of ALL) for (const code of [KEY.channelUp, KEY.channelDown, KEY.left, KEY.right, KEY.red, KEY.play, 53]) assert.equal(onKey(code, v) === 'pass', v.step === 'small', JSON.stringify([code, v]));
  for (const v of ALL) { assert.equal(onKey(KEY.up, v), 'up'); assert.equal(onKey(KEY.down, v), 'down'); }
  assert.equal(onKey(KEY.right, view({ step: 'card', many: true })), 'next');
  assert.equal(onKey(KEY.right, view({ step: 'card' })), 'none');
  assert.equal(onKey(KEY.left, view({ step: 'detail', many: true })), 'none');
  assert.equal(onKey(KEY.red, view({ step: 'big' })), 'refresh');
  for (const step of ['big', 'card', 'detail'] as const) assert.equal(onInfoHeld(view({ step })), 'refresh', step);
  assert.equal(onInfoHeld(view({ step: 'small' })), null, 'the small box: a press');
  assert.equal(onInfoHeld(view({ step: 'card', loaded: false })), null, 'one search at a time');
});

test('a running search is never started twice, and Back always leaves it', () => {
  for (const v of ALL.filter((x) => x.step === 'card' && !x.loaded)) {
    for (const code of [KEY.info, KEY.red]) assert.equal(onKey(code, v), 'none');
    assert.notEqual(onKey(KEY.ok, v), 'search');
    assert.equal(onKey(KEY.back, v), 'big');
  }
});
