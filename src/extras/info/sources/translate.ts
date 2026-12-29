// Texts and genres in the interface language when a service only has English.
import { GENRES, wordsIn } from '../../../languages.ts';
import type { Details, Fetch } from './source.ts';

/** MyMemory: free keyless translation (about 5,000 characters a day per connection). Splits on sentences under its 500-byte limit. */
export async function translate(get: Fetch, text: string, from: string, to: string): Promise<string | null> {
  const chunks: string[] = [];
  let cur = '';
  for (const sentence of text.match(/[^.!?…]+[.!?…]*\s*/g) || [text]) {
    if ((cur + sentence).length > 450 && cur) { chunks.push(cur); cur = ''; }
    cur += sentence;
  }
  if (cur) chunks.push(cur);
  const out: string[] = [];
  for (const c of chunks.slice(0, 3)) {
    const r = (await get(`https://api.mymemory.translated.net/get?q=${encodeURIComponent(c.trim())}&langpair=${from}|${to}`)) as { responseStatus?: number | string; responseData?: { translatedText?: string } };
    const t = r && Number(r.responseStatus) === 200 && r.responseData && r.responseData.translatedText;
    if (!t || /MYMEMORY WARNING|QUERY LENGTH LIMIT/i.test(t)) return null;
    out.push(t);
  }
  return out.join(' ');
}

/** English genre names in `lang`, joined ones ("Action & Adventure") apart; null when none is known. */
export function genresIn(genres: string[], lang: string): string[] | null {
  const words = wordsIn(lang, 'genres');
  const out = genres.flatMap((g) => g.split(' & ')).map((g) => words[GENRES.indexOf(g === 'Science Fiction' ? 'Sci-Fi' : g)]).filter(Boolean);
  return out.length ? out : null;
}

/** Puts a machine translation of `text` on the card, marked as one. False when the service had none. */
export async function translatePlot(get: Fetch, d: Details, text: string, from: string, to: string): Promise<boolean> {
  const plot = await translate(get, text, from, to).catch(() => null);
  if (!plot) return false;
  Object.assign(d, { plot, plotLang: to, machine: true });
  d.source.push('MyMemory');
  return true;
}
