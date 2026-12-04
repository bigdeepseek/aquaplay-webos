// AquaPlay's parental control hides adult channels behind the PIN, but recognises them by
// English words only (adult, xxx, erotic...). Playlists name the group in their own language
// ("Erwachsene", "Взрослые"...), so nothing was hidden. This adds such words across AquaPlay's
// languages to its own check; the hide/unlock flow is unchanged. (Romance languages' adultos/
// adulte/adulti already contain "adult", which AquaPlay matches itself.)

export const ADULT_EXTRA = /(^|[^a-z])(erwachsen|erotik|dorosł|yetişkin)|(^|[^а-яё])(взросл|эроти[кч]|порн|для\s+взрослых)/i;

// Viewers can extend the list without code: a comma-separated list under this key in the
// app's local storage. AquaPlay's "Reset everything" clears it with the other webos.* keys.
export const WORDS_KEY = 'webos.adult.words';

export function customWords(storage?: Pick<Storage, 'getItem'>): string[] {
  try { return ((storage && storage.getItem(WORDS_KEY)) || '').toLowerCase().split(/[,\n]+/).map((s) => s.trim()).filter(Boolean); }
  catch { return []; }
}

interface Ch { adult?: boolean; group?: string; name?: string }
type U = { isAdult?: ((c: Ch) => boolean) & { __webos?: boolean } };

export function hookAdult(win: { U?: U; localStorage?: Storage }): boolean {
  const u = win.U, orig = u && u.isAdult;
  if (!u || typeof orig !== 'function') return false;
  if (orig.__webos) return true;
  const extra = customWords(win.localStorage);
  const hit = (s?: string) => { const v = String(s || ''); return ADULT_EXTRA.test(v) || (!!extra.length && extra.some((w) => v.toLowerCase().indexOf(w) >= 0)); };
  const isAdult = (c: Ch) => orig.call(u, c) || (!!c && (hit(c.group) || hit(c.name)));
  (isAdult as U['isAdult'] & object).__webos = true;
  u.isAdult = isAdult;
  return true;
}

/** Before AquaPlay builds its lists (the bridge loads first, so this listener runs first). */
export function installAdult(win: Window): void {
  win.document.addEventListener('DOMContentLoaded', () => { hookAdult(win as never); });
}
