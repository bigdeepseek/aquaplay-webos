// AquaPlay's parental control hides adult channels behind the PIN, but recognises them by
// English words only. Playlists name the group in their own language, so nothing was hidden.
// This adds such words in AquaPlay's languages to its own check; the hide/unlock flow is unchanged.
import { KEPT, safe, whenReady, wrap, type Aqua, type AquaWindow } from '../aquaplay.ts';
import { anyOf, everyWord } from '../languages.ts';

const ADULT = new RegExp(anyOf(everyWord('adult'), 'start'), 'iu');

/** Viewers can extend the list without code: comma-separated words in the app's local storage. */
const customWords = (storage?: Pick<Storage, 'getItem'>): string[] =>
  (safe(() => storage?.getItem(KEPT.adultWords)) || '').toLowerCase().split(/[,\n]+/).map((s) => s.trim()).filter(Boolean);

export function hookAdult(win: Pick<Aqua, 'U'> & { localStorage?: Pick<Storage, 'getItem'> }): boolean {
  const extra = customWords(safe(() => win.localStorage));
  const hit = (s = '') => ADULT.test(s) || extra.some((w) => s.toLowerCase().indexOf(w) >= 0);
  return wrap(win.U, 'isAdult', (original) => (c) => original.call(win.U, c) || (!!c && (hit(c.group) || hit(c.name))));
}

/** Before AquaPlay builds its lists. */
export function installAdult(win: AquaWindow): void { whenReady(win, () => { hookAdult(win); }); }
