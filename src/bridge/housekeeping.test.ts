import { test } from 'node:test';
import assert from 'node:assert/strict';
import { hookHousekeeping } from './housekeeping.ts';

function memoryStorage(init: Record<string, string>): Storage {
  const m = new Map(Object.entries(init));
  return { get length() { return m.size; }, key: (i: number) => [...m.keys()][i] ?? null, getItem: (k: string) => m.get(k) ?? null,
    setItem: (k: string, v: string) => void m.set(k, v), removeItem: (k: string) => void m.delete(k), clear: () => m.clear() } as Storage;
}

test("AquaPlay's clean-up actions also clean the bridge's keys, and still run", () => {
  const s = memoryStorage({ 'webos.info.cache.v5': '{}', 'webos.info.enabled': '0', 'other.app.state': 'keep' });
  let ran = 0;
  const win = { Store: { resetSettings: () => ran++, factoryReset: () => ran++ }, App: { refreshPlaylist: () => ran++ } };
  assert.equal(hookHousekeeping(win as unknown as Window, s), true);
  (win.App.refreshPlaylist as () => void)();
  assert.equal(s.getItem('webos.info.cache.v5'), null);
  assert.equal(s.getItem('webos.info.enabled'), '0');
  (win.Store.factoryReset as () => void)();
  assert.equal(s.getItem('webos.info.enabled'), null);
  assert.equal(s.getItem('other.app.state'), 'keep', "AquaPlay's own data is AquaPlay's business");
  assert.equal(ran, 2);
  assert.equal(hookHousekeeping(win as unknown as Window, s), true, 'hooking twice is harmless');
});
