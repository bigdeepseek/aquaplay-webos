import { test } from 'node:test';
import assert from 'node:assert/strict';
import { hookAdult } from './adult.ts';

test('parental control also recognises non-English adult groups and names', () => {
  const win = { U: { isAdult: (c: { group?: string; name?: string }) => /xxx/i.test(String(c.group || c.name)) } };
  assert.equal(hookAdult(win), true);
  const is = win.U.isAdult;
  assert.equal(is({ group: 'Für Erwachsene', name: 'Kanal 2' }), true, 'German');
  assert.equal(is({ group: 'Dla dorosłych', name: 'Kanał 3' }), true, 'Polish');
  assert.equal(is({ group: 'Yetişkin', name: 'Kanal 4' }), true, 'Turkish');
  assert.equal(is({ group: 'Взрослые', name: 'Канал 1' }), true, 'the group name alone triggers');
  assert.equal(is({ group: 'Кино', name: 'Эротика HD' }), true);
  assert.equal(is({ group: 'XXX', name: 'x' }), true, 'AquaPlay\'s own words still count');
  assert.equal(is({ group: 'Детские', name: 'Мульт' }), false);
  assert.equal(is({ group: 'Кино', name: 'Невзрослые игры' }), false, 'word start only');
  hookAdult(win);
  assert.equal(win.U.isAdult, is, 'wrapped once');
});

test('viewers can add their own words (webos.adult.words)', () => {
  const storage = { getItem: (k: string) => (k === 'webos.adult.words' ? 'spicy, night club' : null) } as Storage;
  const win = { U: { isAdult: () => false }, localStorage: storage };
  hookAdult(win);
  const is = win.U.isAdult;
  assert.equal(is({ group: 'Movies', name: 'Spicy TV' }), true, 'custom word, case-insensitive');
  assert.equal(is({ group: 'Night Club', name: 'x' }), true);
  assert.equal(is({ group: 'Movies', name: 'Daylight' }), false);
  const bare = { U: { isAdult: () => false } };
  hookAdult(bare);
  assert.equal(bare.U.isAdult({ group: 'Movies', name: 'Spicy TV' }), false, 'no storage: defaults only');
});
