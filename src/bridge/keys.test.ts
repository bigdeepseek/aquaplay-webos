import { test } from 'node:test';
import assert from 'node:assert/strict';
import { installKeyRemap, isBack, KEY, SUPPORTED_KEYS } from './keys.ts';

test('only webOS Back needs remapping; it becomes Tizen Back', () => {
  const real = globalThis.KeyboardEvent, heard: Record<string, (e: unknown) => void> = {}, sent: { type: string; keyCode: number }[] = [];
  globalThis.KeyboardEvent = class { type: string; constructor(type: string) { this.type = type; } } as never;
  try {
    installKeyRemap({ addEventListener: (type: string, f: (e: unknown) => void) => { heard[type] = f; }, document: { body: { dispatchEvent: (e: never) => sent.push(e) } } } as never);
    let stopped = 0;
    const press = (keyCode: number) => { for (const type of ['keydown', 'keyup']) heard[type]({ type, keyCode, preventDefault() {}, stopImmediatePropagation() { stopped++; } }); };
    press(KEY.ok); press(KEY.info);
    assert.equal(stopped, 0, 'every other key passes');
    press(KEY.back);
    assert.equal(stopped, 2);
    assert.deepEqual(sent.map((e) => [e.type, e.keyCode]), [['keydown', 10009], ['keyup', 10009]]);
  } finally { globalThis.KeyboardEvent = real; }
  assert.ok([KEY.back, KEY.tizenBack, KEY.esc].every(isBack) && !isBack(KEY.ok));
});

test('supported keys use webOS codes under the Tizen names AquaPlay matches', () => {
  const by = Object.fromEntries(SUPPORTED_KEYS.map((k) => [k.name, k.code]));
  assert.equal(by.ChannelUp, 33);
  assert.equal(by.ChannelDown, 34);
  assert.equal(by.ColorF0Red, 403);
  assert.equal(by.Info, 457);
  assert.equal(by['5'], 53);
});

test('only this app is reported as installed', async () => {
  const { createTizen } = await import('./tizen.ts');
  const app = createTizen({ id: 'com.example.app', version: '1' }, () => {}).application;
  assert.equal(app.getAppInfo().id, 'com.example.app');
  assert.equal(app.getAppInfo('com.example.app').version, '1');
  assert.throws(() => app.getAppInfo('other.app'), { name: 'NotFoundError' });
});
