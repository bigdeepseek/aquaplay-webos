// The one place that knows AquaPlay from the inside: the parts of it we call, how we hook into it
// without touching its files, and the names the build checks in every new release.

export interface Channel { name?: string; group?: string; adult?: boolean }
export interface GuideEntry { s: number; e: number; t: string; d?: string }
export type Vars = Record<string, string | number>;

/** AquaPlay's own objects. All optional: they appear while it starts, and a release may move them. */
export interface Aqua {
  T?: (s: string, v?: Vars) => string;
  App?: { refreshPlaylist?: (what?: string) => void };
  Channels?: { playingChannel?: () => Channel | null; isFullscreen?: () => boolean; _hideOsd?: () => void; channels?: () => Channel[] };
  Crash?: { bye?: (reason: string) => void };
  EPG?: { hasData?: () => boolean; nowNext?: (ch: Channel, at: number) => { now?: GuideEntry } | null; list?: (ch: Channel) => GuideEntry[]; episode?: (p: GuideEntry, long?: boolean) => string };
  Idle?: { setSleep: (min: number) => void; sleepMinutes: () => number };
  Keys?: { act?: (action: string) => void; nothingOver?: () => boolean; holdOk?: () => void };
  Player?: { isPlaying: () => boolean };
  Store?: {
    settings?: () => { dpad?: { okHold?: string }; freezeReload?: number; descScroll?: string }; activeProfile?: () => { id: string } | null;
    needsPin?: (profile: string, ch: Channel) => boolean; resetSettings?: () => void; factoryReset?: () => void;
  };
  U?: { noPointer?: boolean; isAdult?: (c: Channel) => boolean; zapOn?: () => boolean; hhmm?: (d: Date) => string; timeSpan?: (s: number, e: number) => string; dateLabel?: (d: Date, style: string) => string };
}
export type AquaWindow = Window & Aqua;

/** Names in AquaPlay's code and styles that the bridge relies on; the build fails when a release drops one. */
export const CONTRACT = ['webapis.avplay', 'AQUAPLAY_UPDATE', 'DOMContentLoaded', 'Crash=', 'bye=',
  'factoryReset=', 'resetSettings=', 'refreshPlaylist=', 'needsPin=', 'activeProfile=', 'freezeReload', 'okHold', 'descScroll',
  'nowNext=', 'episode=', 'playingChannel=', 'isFullscreen=', '_hideOsd=', '.act=function', 'nothingOver=', 'holdOk=',
  'noPointer=', 'isAdult=', 'zapOn=', 'hhmm=', 'timeSpan=', 'dateLabel=', 'setSleep=', 'sleepMinutes=', 'isPlaying=',
  'epg-row', 'ch-row', 'ch-what', 'playing-full', 'pi-next', 'pi-meta', 'with-pause', 'osd-quality', 'osd-over', 'osd-back', 'stall-warn', 'AquaPlay {v} is available'];

/** A call into AquaPlay or the TV that must never break anything: undefined when it fails. */
export function safe<T>(call: () => T): T | undefined {
  try { return call(); } catch { return undefined; }
}

/** Runs once AquaPlay's scripts are loaded but before it starts: our listener was registered first. */
export function whenReady(win: Window, run: () => void): void {
  if (win.document.readyState === 'loading') win.document.addEventListener('DOMContentLoaded', run);
  else run();
}

type Fn = (...args: never[]) => unknown;
/** Replaces a function of AquaPlay's with ours around it, once. False when AquaPlay has no such function. */
export function wrap<O extends object, K extends keyof O>(obj: O | undefined, name: K, around: (original: NonNullable<O[K]>) => NonNullable<O[K]>): boolean {
  const original = obj && obj[name] as (Fn & { __webos?: boolean }) | undefined;
  if (!obj || typeof original !== 'function') return false;
  if (original.__webos) return true;
  const ours = around(original as NonNullable<O[K]>);
  (ours as { __webos?: boolean }).__webos = true;
  obj[name] = ours;
  return true;
}

/** AquaPlay's own translation, English until it is ready. */
export function say(aqua: Aqua, text: string, vars: Vars = {}): string {
  const out = safe(() => aqua.T?.(text, vars)) || text;
  return Object.keys(vars).reduce((s, k) => s.replace(`{${k}}`, String(vars[k])), out);
}

// What the bridge keeps in the app's storage. Everything starts with the prefix, so AquaPlay's clean-up covers it.
const PREFIX = 'webos.';
export const KEPT = { all: PREFIX, cache: PREFIX + 'info.cache.', infoOn: PREFIX + 'info.enabled', adultWords: PREFIX + 'adult.words', update: PREFIX + 'update' };

/** Removes the keys that start with `prefix`, except `keep`. Returns how many. */
export function forget(storage: Storage, prefix: string, keep?: string): number {
  const keys = Array.from({ length: storage.length }, (_, i) => storage.key(i) || '').filter((k) => k.indexOf(prefix) === 0 && k !== keep);
  keys.forEach((k) => storage.removeItem(k));
  return keys.length;
}
