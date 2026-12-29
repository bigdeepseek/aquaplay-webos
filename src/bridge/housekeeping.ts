// AquaPlay's own clean-up actions also clean what the bridge keeps in storage.
import { forget, KEPT, safe, whenReady, wrap, type Aqua, type AquaWindow } from '../aquaplay.ts';

/** False when AquaPlay has none of these actions. */
export function hookHousekeeping(win: Aqua, storage: Storage): boolean {
  const alsoForget = (what: string) => (original: (part?: string) => void) => function (this: unknown, part?: string) { safe(() => forget(storage, what)); return original.call(this, part); };
  return [
    wrap(win.App, 'refreshPlaylist', alsoForget(KEPT.cache)),    // "Clear cached data"
    wrap(win.Store, 'resetSettings', alsoForget(KEPT.infoOn)),   // "Reset settings"
    wrap(win.Store, 'factoryReset', alsoForget(KEPT.all)),       // "Reset everything"
  ].every(Boolean);
}

export function installHousekeeping(win: AquaWindow): void { whenReady(win, () => { safe(() => hookHousekeeping(win, win.localStorage)); }); }
