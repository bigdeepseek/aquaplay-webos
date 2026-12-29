// Turns a raw guide (EPG) title into a search query plus hints. Guide titles
// carry types, season/episode markers, episode names and age ratings in
// many languages; only the work's own name is worth searching for.

import { anyOf, everyGenre, GENRES, everyWord, isCounter, LATIN_FOR, literal, MARKS, ORDINAL, PAIR_FOR, PAIRS, SAYS } from '../../languages.ts';

export type Kind = 'movie' | 'series' | 'show';

export interface ParsedTitle {
  query: string;          // best name to search for
  fallbacks: string[];    // shorter variants, tried in order when `query` finds nothing
  kind?: Kind;
  year?: number;
  season?: number;
  episode?: number;
  genre?: string;         // from the description or a mark: ranks matching genres up
}

// "Film: Name", "Series: Name", and the abbreviations of your own (MARKS).
const TYPES: [RegExp, Kind][] = (['film', 'series'] as const).map((f) => [new RegExp(`^${anyOf(everyWord(f), 'whole')}\\s*[:|]\\s*`, 'iu'), f === 'film' ? 'movie' : 'series']);
const MARK_RE = new RegExp(`^(${Object.keys(MARKS).map(literal).join('|') || '(?!)'})\\.?\\s+`, 'i');

// A season or an episode is a word before its number ("Season 3") or after it ("3. Staffel", "5th episode").
const before = (words: string[]) => new RegExp(`${anyOf(words.filter((w) => !isCounter(w)), 'start')}[\\s.:]*(\\d{1,4})(?!\\d)`, 'iu');
const after = (words: string[]) => new RegExp(`(?:${ORDINAL}\\s*|(?<![\\p{L}\\p{N}]))(\\d{1,4})(?:[-:'’]?\\p{L}{1,3})?[\\s.]*${anyOf(words, 'whole')}`, 'iu');
const SEASON = [before, after].map((side) => side(everyWord('season'))), EPISODE = [before, after].map((side) => side(everyWord('episode')));
/** Both numbers are written the same way round, so the first one found decides how the title is read. */
function numbered(t: string): (RegExpExecArray | null)[] {
  const first = (side: number) => Math.min(...[SEASON, EPISODE].map((re) => { const m = re[side].exec(t); return m ? m.index : Infinity; }));
  const side = first(0) <= first(1) ? 0 : 1;
  return [SEASON, EPISODE].map((re) => re[side].exec(t) || re[1 - side].exec(t));
}
const SXEX_RE = /\bS(\d{1,2})\s*E(\d{1,3})\b/i;
const YEAR_RE = /\((19\d{2}|20\d{2})\)|,\s*(19\d{2}|20\d{2})\s*$/;
const AGE_RE = /[([]\s*(?:\d{1,2}\s*\+|[-+]\s*\d{1,2})\s*[)\]]|\b\d{1,2}\+(?=\s|$)|(?<=\s)\+\d{1,2}(?=\s|$)/g;

/** "Season 1, episode 5. ...": what a description opens with, when it names both. */
function opening(desc: string): [number, number] | undefined {
  const [s, e] = numbered(desc.slice(0, 60));
  return s && e && Math.min(s.index, e.index) < 4 ? [+s[1], +e[1]] : undefined;
}

export function parseTitle(raw: string, desc = ''): ParsedTitle {
  let t = String(raw || '').replace(/[«»"“”„]/g, ' ').replace(/^[^\p{L}\p{N}]+/u, '').replace(/\s+/g, ' ').trim();
  const out: ParsedTitle = { query: '', fallbacks: [] };

  const mark = MARK_RE.exec(t);
  if (mark) { [out.kind, out.genre] = MARKS[mark[1].toLowerCase()].split(' ') as [Kind, string?]; t = t.slice(mark[0].length); }
  for (const [re, kind] of TYPES) { const type = re.exec(t); if (type && type[0].length < t.length) { out.kind = kind; t = t.slice(type[0].length); break; } }

  const y = YEAR_RE.exec(t);
  if (y) { out.year = Number(y[1] || y[2]); t = t.replace(y[0], ' '); }
  t = t.replace(AGE_RE, ' ');

  // Some guides write the episode after a separator: "Title | 7".
  const sep = /\s*[\u2500-\u257f|]\s*(\d{1,4})\s*$/.exec(t);
  if (sep) { out.episode = +sep[1]; out.kind = out.kind || 'series'; t = t.slice(0, sep.index); }
  const sxe = SXEX_RE.exec(t);
  if (sxe) { out.season = +sxe[1]; out.episode = +sxe[2]; out.kind = 'series'; }
  const [s, e] = numbered(t);
  if (s) { out.season = +s[1]; out.kind = 'series'; }
  if (e) { out.episode = +e[1]; out.kind = out.kind || 'series'; }
  // A description that opens with both numbers tells a series, also under a film's mark or an abbreviation nobody knows.
  const told = isShow(raw, desc) ? undefined : opening(desc);
  if (told) { out.kind = 'series'; out.season = out.season || told[0]; out.episode = out.episode || told[1]; }

  // The name ends where the first season/episode marker starts.
  const cut = [sxe, s, e].filter(Boolean).map((m) => (m as RegExpExecArray).index).sort((a, b) => a - b)[0];
  if (cut !== undefined) t = t.slice(0, cut);

  // "Name (episode or topic)": the parenthesised part is not the work's name.
  t = t.replace(/\s*\([^)]*\)?\s*$/, '').replace(/\s*\([^)]*\)\s*/g, ' ');
  // "Name 6 Episode title" on a series: a bare number after the name is the season.
  if (out.kind === 'series') {
    const bare = /^(.+?\S)\s+(\d{1,2})(?:\s+\S.*)?$/.exec(t);
    if (bare && !/\d$/.test(bare[1])) { t = bare[1]; out.season = out.season || +bare[2]; }
  }
  t = t.replace(/[\s.,:;–—…-]+$/, '').replace(/\s+/g, ' ').trim();

  out.query = t;
  // Shorter variants: before " - ", ":", ". " (episode titles and subtitles).
  for (const sep of [' - ', ' – ', ': ', '. ']) {
    const i = t.indexOf(sep);
    if (i > 1) { const v = t.slice(0, i).trim(); if (v && v !== t && out.fallbacks.indexOf(v) < 0) out.fallbacks.push(v); }
  }
  return out;
}

/** The title without its last word, without its last two and so on, down to `least` words. The browser knows the words of scripts without spaces. */
export function shorter(title: string, least = 2): string[] {
  const { Segmenter } = Intl as unknown as { Segmenter?: new (lang?: string, how?: { granularity: string }) => { segment: (s: string) => Iterable<{ index: number; segment: string; isWordLike?: boolean }> } };
  const ends: number[] = [];
  if (Segmenter) for (const w of Array.from(new Segmenter(undefined, { granularity: 'word' }).segment(title))) { if (w.isWordLike) ends.push(w.index + w.segment.length); }
  else title.replace(/[\p{L}\p{N}\p{M}]+/gu, (w, at: number) => { ends.push(at + w.length); return w; });
  return ends.slice(least - 1, -1).reverse().map((end) => title.slice(0, end));
}

/**
 * What to try for a title nobody knows, in rounds: a word less at its end each time, and the same without its first
 * word. So a mark or an ending in any language goes without anyone having to know it. One word stays only of "Name 1999".
 */
export function attempts(title: string, rounds: number): string[][] {
  const less = (t: string) => { const all = shorter(t), one = /^(\S+)\s+(?:19|20)\d\d$/.exec(t); return all.length || !one ? all : [one[1]]; };
  const rest = title.replace(/^\S+\s+/, ''), ways = [less(title), rest !== title && /\s/.test(rest) ? [rest].concat(less(rest)) : []];
  return Array.from({ length: rounds }, (_, i) => ways.map((w) => w[i]).filter(Boolean)).filter((r) => r.length);
}

/** The year a title had right behind this part of it. */
export const yearAfter = (title: string, short: string): number | undefined =>
  +(/^\s+((?:19|20)\d\d)$/.exec(title.slice(title.lastIndexOf(short) + short.length)) || [])[1] || undefined;

/** Lower-case, accent-free, Latin-transliterated form for comparing names across scripts. */
export function normalize(s: string): string {
  // Once before and once after the accents are taken off: some letters carry one of their own.
  return String(s || '').toLowerCase().replace(PAIRS, (p) => PAIR_FOR[p]).replace(/[^\0-\u024f]/g, (c) => LATIN_FOR[c] ?? c)
    .normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[^\0-\u024f]/g, (c) => LATIN_FOR[c] ?? c)
    .replace(/kh/g, 'h').replace(/[^\p{L}\p{N}]+/gu, ' ').trim();
}

/** 0..1 similarity of two names (Dice coefficient on character bigrams of the normalized forms). */
export function similarity(a: string, b: string): number {
  const x = normalize(a).replace(/ /g, ''), y = normalize(b).replace(/ /g, '');
  if (!x || !y) return 0;
  if (x === y) return 1;
  const grams = (s: string) => { const m: Record<string, number> = {}; for (let i = 0; i < s.length - 1; i++) { const g = s.slice(i, i + 2); m[g] = (m[g] || 0) + 1; } return m; };
  const gx = grams(x), gy = grams(y);
  let inter = 0, total = 0;
  for (const k in gx) { total += gx[k]; if (gy[k]) inter += Math.min(gx[k], gy[k]); }
  for (const k in gy) total += gy[k];
  return total ? (2 * inter) / total : 0;
}

/** Share of `a`'s words that have a close counterpart in `b` (handles transliteration drift). */
function coverage(a: string[], b: string[]): number {
  if (!a.length) return 0;
  let n = 0;
  for (const w of a) if (b.some((v) => v === w || (w.length > 3 && similarity(w, v) >= 0.75))) n++;
  return n / a.length;
}

/** Name match that also demands the two names have the same words: "The Tempest" is not "The Tempest Returns". */
export function nameScore(candidate: string, query: string): number {
  const c = normalize(candidate).split(' ').filter(Boolean), q = normalize(query).split(' ').filter(Boolean);
  return similarity(candidate, query) * Math.min(coverage(c, q), coverage(q, c));
}

// Languages of each script AquaPlay supports, the likeliest first. A guide is often in another
// language than the interface, so names are searched and compared in the title's own script.
const SCRIPTS: [RegExp, string[]][] = [
  [/[\u3040-\u30ff]/, ['ja']], [/[\uac00-\ud7af]/, ['ko']], [/[\u3400-\u9fff]/, ['zh', 'ja', 'zh-hans', 'zh-hant', 'zh-cn', 'zh-tw', 'zh-hk']],
  [/[\u0370-\u03ff]/, ['el']], [/[\u0590-\u05ff]/, ['he']], [/[\u067e\u0686\u0698\u06af]/, ['fa']], [/[\u0600-\u06ff]/, ['ar', 'fa']], [/[\u0900-\u097f]/, ['hi']],
  [/[\u0454\u0456\u0457\u0491]/i, ['uk']], [/[\u0400-\u04ff]/, ['ru', 'uk', 'bg', 'sr', 'be']],
];
const LATIN = ['en', 'es', 'fr', 'de', 'pt', 'pt-br', 'it', 'pl', 'fi', 'tr', 'vi', 'nl', 'ro', 'sv', 'cs', 'id', 'hu', 'da', 'nb', 'mul'];
export const nameLangs = (title: string): string[] => (SCRIPTS.filter(([re]) => re.test(title))[0] || [0, LATIN])[1] as string[];
/** The language to search a title in: the interface's own when it is written that way, else the title's. */
export const titleLang = (title: string, ui: string): string => { const l = nameLangs(title); return l.indexOf(ui) >= 0 ? ui : l[0]; };

/** Edits (a wrong, missing, extra or swapped letter) between two words, counted up to 3. */
function edits(a: string, b: string): number {
  if (Math.abs(a.length - b.length) > 2) return 3;
  let old: number[] = [], prev = Array.from({ length: b.length + 1 }, (_, i) => i);
  for (let i = 1; i <= a.length; i++) {
    const row = [i];
    for (let j = 1; j <= b.length; j++) {
      row[j] = Math.min(prev[j] + 1, row[j - 1] + 1, prev[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
      if (i > 1 && j > 1 && a[i - 1] === b[j - 2] && a[i - 2] === b[j - 1]) row[j] = Math.min(row[j], old[j - 2] + 1);
    }
    old = prev; prev = row;
  }
  return Math.min(3, prev[b.length]);
}
/** One word written with a slip: one letter in a short word, two in a long one. Numbers must be equal. */
export const slip = (a: string, b: string): boolean => { const n = Math.min(a.length, b.length); return a === b || (!/\d/.test(a + b) && n >= 4 && edits(a, b) <= (n >= 7 ? 2 : 1)); };
const ARTICLE = /^(the|a|an|der|die|das|le|la|les|el|los|las|il|lo|gli|o|os|as)$/;
/** The same name with a typing slip: every word has its pair, numbers are equal. A subtitle may be missing. */
export function misspelt(candidate: string, query: string): boolean {
  const words = (s: string) => normalize(s).split(' ').filter((w) => w && !ARTICLE.test(w));
  const q = words(query);
  if (q.join('').length < 6) return false;
  return [candidate, candidate.split(/[:.–—]|\s-\s/)[0]].some((name) => {
    const c = words(name);
    return c.length === q.length && c.every((w, i) => slip(w, q[i]));
  });
}

export interface Evidence { years: number[]; words: string[] }

/** Years and distinctive words (names) from the guide's description, for checking candidates. */
export function evidence(desc: string | undefined): Evidence {
  const text = String(desc || '');
  const years: number[] = [];
  const re = /(?:^|[\s(,])((?:19\d|20[0-4])\d)(?!\d)/g;
  let m: RegExpExecArray | null;
  while ((m = re.exec(text))) if (years.indexOf(+m[1]) < 0) years.push(+m[1]);
  const words = normalize(text).split(' ').filter((w) => w.length >= 3);
  return { years, words: words.filter((w, i) => words.indexOf(w) === i) };
}

/** Consonant skeleton of a name, stable across scripts: Tolstoy and Tolstoi are both tlst. */
export function skeleton(word: string): string {
  return normalize(word).replace(/ /g, '')
    .replace(/dzh|zh/g, 'j').replace(/ph/g, 'f').replace(/ck/g, 'k').replace(/q/g, 'k').replace(/x/g, 'ks')
    .replace(/c(?=[eiy])/g, 's').replace(/c/g, 'k').replace(/th/g, 't').replace(/w/g, 'u').replace(/z/g, 's').replace(/h/g, '')
    .replace(/[aeiouy]/g, '').replace(/(.)\1+/g, '$1');
}

/** How many of `names` (cast/director) have their surname in the description. */
export function peopleHits(names: string[], ev: Evidence): number {
  const bones = ev.words.map(skeleton).filter((b) => b.length >= 2);
  let n = 0;
  for (const name of names.slice(0, 10)) {
    const parts = normalize(name).split(' ').filter((w) => w.length >= 3);
    const sur = parts.length ? skeleton(parts[parts.length - 1]) : '';
    if (sur.length >= 2 && bones.indexOf(sur) >= 0) n++;
  }
  return n;
}

// TV programmes (news, talk, games) live in TV-guide data, not film databases.
const SHOW_RE = new RegExp(anyOf(everyWord('show'), 'whole'), 'iu'), SAYS_RE = new RegExp(anyOf(SAYS, 'whole'), 'iu');

const isShow = (title: string, desc: string): boolean => SHOW_RE.test(title) || SHOW_RE.test(desc.split(/[.!?]\s/)[0]) || SAYS_RE.test(desc);

/** Film / series / TV programme, from the guide's own signals; undefined when unclear. */
export const classify = (p: ParsedTitle, title: string, desc = ''): Kind | undefined => p.kind || (isShow(title, desc) ? 'show' : undefined);

// Genre words in guide descriptions and in database genres, per hint.
const says = (genre: string) => new RegExp(everyGenre(genre).map(literal).join('|'), 'iu');
export const GENRE_RE: Record<string, RegExp> = Object.fromEntries(GENRES.map((g) => [g.toLowerCase(), says(g)]));
/** Genre hint from the description's first sentence, when the title has no prefix. */
export function genreFromText(text: string): 'animation' | 'documentary' | undefined {
  const first = String(text || '').split(/[.!?]\s/)[0];
  return GENRE_RE.animation.test(first) ? 'animation' : GENRE_RE.documentary.test(first) ? 'documentary' : undefined;
}
