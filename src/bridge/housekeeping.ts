// AquaPlay's own clean-up actions also clean what the bridge keeps (keys under "webos.").
// Wrapped at runtime, so AquaPlay's files stay untouched.
export const PREFIX = 'webos.';

interface Aqua { Store?: Record<string, unknown>; App?: Record<string, unknown> }

export function removeKeys(storage: Storage, test: (k: string) => boolean): number {
  const keys: string[] = [];
  for (let i = 0; i < storage.length; i++) { const k = storage.key(i); if (k && test(k)) keys.push(k); }
  keys.forEach((k) => storage.removeItem(k));
  return keys.length;
}

function wrap(obj: Record<string, unknown> | undefined, name: string, after: () => void): boolean {
  const fn = obj && obj[name];
  if (typeof fn !== 'function' || (fn as { __webos?: boolean }).__webos) return false;
  const wrapped = function (this: unknown, ...args: unknown[]) {
    try { after(); } catch { /* never break AquaPlay's own action */ }
    return (fn as (...a: unknown[]) => unknown).apply(this, args);
  };
  (wrapped as unknown as { __webos: boolean }).__webos = true;
  obj![name] = wrapped;
  return true;
}

/** Returns true once AquaPlay's Store/App exist and the hooks are in place. */
export function hookHousekeeping(win: Window & Aqua, storage: Storage = win.localStorage): boolean {
  if (!win.Store || !win.App) return false;
  wrap(win.App, 'refreshPlaylist', () => removeKeys(storage, (k) => k.indexOf(PREFIX + 'info.cache') === 0));   // "Clear cached data"
  wrap(win.Store, 'resetSettings', () => removeKeys(storage, (k) => k === PREFIX + 'info.enabled'));            // "Reset settings"
  wrap(win.Store, 'factoryReset', () => removeKeys(storage, (k) => k.indexOf(PREFIX) === 0));                   // "Reset everything"
  return true;
}

export function installHousekeeping(win: Window): void {
  let tries = 0;
  const t = setInterval(() => { if (hookHousekeeping(win as Window & Aqua) || ++tries > 120) clearInterval(t); }, 500);
}
