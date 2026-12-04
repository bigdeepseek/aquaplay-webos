import { test } from 'node:test';
import assert from 'node:assert/strict';
import { REMAP, SUPPORTED_KEYS, TIZEN_BACK, WEBOS_BACK } from './keys.ts';

test('only webOS Back needs remapping; it becomes Tizen Back', () => {
  assert.deepEqual(REMAP, { [WEBOS_BACK]: TIZEN_BACK });
  assert.equal(TIZEN_BACK, 10009);
});

test('supported keys use webOS codes under the Tizen names AquaPlay matches', () => {
  const by = Object.fromEntries(SUPPORTED_KEYS.map((k) => [k.name, k.code]));
  assert.equal(by.ChannelUp, 33);
  assert.equal(by.ChannelDown, 34);
  assert.equal(by.ColorF0Red, 403);
  assert.equal(by.Info, 457);
  assert.equal(by['5'], 53);
});
