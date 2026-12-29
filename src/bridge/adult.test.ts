import { test } from 'node:test';
import assert from 'node:assert/strict';
import { hookAdult } from './adult.ts';

// The words of every language are checked in src/languages.test.ts.
test("parental control keeps AquaPlay's own words and looks at the start of a word only", () => {
  const win = { U: { isAdult: (c: { group?: string; name?: string }) => /xxx/i.test(String(c.group || c.name)) } };
  assert.equal(hookAdult(win), true);
  const is = win.U.isAdult;
  assert.equal(is({ group: 'XXX', name: 'x' }), true);
  assert.equal(is({ group: 'For adults', name: 'Channel 1' }), true, 'the group name alone is enough');
  assert.equal(is({ group: 'Movies', name: 'Adult 1' }), true, 'so is the channel name');
  assert.equal(is({ group: 'Movies', name: 'Nonadult' }), false);
  hookAdult(win);
  assert.equal(win.U.isAdult, is, 'wrapped once');
});

test('viewers can add their own words (webos.adult.words)', () => {
  const storage = { getItem: (k: string) => (k === 'webos.adult.words' ? 'alpha, beta two' : null) } as Storage;
  const win = { U: { isAdult: () => false }, localStorage: storage };
  hookAdult(win);
  const is = win.U.isAdult;
  assert.equal(is({ group: 'Movies', name: 'Alpha TV' }), true, 'any case');
  assert.equal(is({ group: 'Beta Two', name: 'x' }), true);
  assert.equal(is({ group: 'Movies', name: 'Gamma' }), false);
  const bare = { U: { isAdult: () => false } };
  hookAdult(bare);
  assert.equal(bare.U.isAdult({ group: 'Movies', name: 'Alpha TV' }), false, 'no storage: defaults only');
});
