// Turns a raw guide (EPG) title into a search query plus hints. Guide titles
// carry type prefixes, season/episode markers, episode names and age ratings in
// many languages; only the work's own name is worth searching for.

export type Kind = 'movie' | 'series' | 'show';

export interface ParsedTitle {
  query: string;          // best name to search for
  fallbacks: string[];    // shorter variants, tried in order when `query` finds nothing
  kind?: Kind;
  year?: number;
  season?: number;
  episode?: number;
  genre?: 'animation' | 'documentary';   // from м/ф, д/с etc. or the description: ranks matching genres up
}

const PREFIX: Record<string, Kind> = {
  'т/с': 'series', 'м/с': 'series', 'д/с': 'series', 'а/с': 'series', 'с/л': 'series',
  'х/ф': 'movie', 'м/ф': 'movie', 'д/ф': 'movie', 'т/ф': 'movie', 'а/ф': 'movie', 'к/ф': 'movie',
};
// The first letter of a prefix carries the genre.
const PREFIX_GENRE: Record<string, 'animation' | 'documentary'> = { м: 'animation', а: 'animation', д: 'documentary' };
const PREFIX_RE = /^(т\/с|м\/с|д\/с|а\/с|с\/л|х\/ф|м\/ф|д\/ф|т\/ф|а\/ф|к\/ф)\.?\s+/i;

const SEASON_RE = /(?:^|[\s.,:(-])(?:season|staffel|saison|temporada|stagione|sezon|sezonul|сезон|сезона)\s*(\d{1,3})(?=$|[\s.,:)])/i;
const SEASON_AFTER_RE = /(?:^|[\s.,(])(\d{1,3})(?:-?й|-?ий)?\s*сезон(?:а)?(?=$|[\s.,:)])/i;
const EPISODE_RE = /(?:^|[\s.,(])(\d{1,4})\s*-?(?:я|й|ая)?\s*(?:episode|folge|épisode|episodio|odcinek|bölüm|серия|серії)(?=$|[\s.,:)])/i;
const EPISODE_BEFORE_RE = /(?:^|[\s.,(])(?:episode|folge|épisode|episodio|odcinek|ep\.?|серия)\s*(\d{1,4})(?=$|[\s.,:)])/i;
const SXEX_RE = /\bS(\d{1,2})\s*E(\d{1,3})\b/i;
const YEAR_RE = /\((19\d{2}|20\d{2})\)|,\s*(19\d{2}|20\d{2})\s*$/;
const AGE_RE = /[([]\s*\d{1,2}\s*\+\s*[)\]]|\b\d{1,2}\+(?=\s|$)/g;
const NOISE_RE = /\((?:subtitles?|untertitel|live|hd|4k|с субтитрами|субтитры|повтор|прямой эфир|премьера)\)/gi;

export function parseTitle(raw: string): ParsedTitle {
  let t = String(raw || '').replace(/[«»"“”„]/g, ' ').replace(/^[^\p{L}\p{N}]+/u, '').replace(/\s+/g, ' ').trim();
  const out: ParsedTitle = { query: '', fallbacks: [] };

  const pre = PREFIX_RE.exec(t);
  if (pre) { out.kind = PREFIX[pre[1].toLowerCase()]; out.genre = PREFIX_GENRE[pre[1].toLowerCase().charAt(0)]; t = t.slice(pre[0].length); }

  const y = YEAR_RE.exec(t);
  if (y) { out.year = Number(y[1] || y[2]); t = t.replace(y[0], ' '); }
  t = t.replace(AGE_RE, ' ').replace(NOISE_RE, ' ');

  // Some guides write the episode after a separator: "Фарго ┊ 7", "Dark ┆ 4", "Title | 3".
  const sep = /\s*[┊┆│|]\s*(\d{1,4})\s*$/.exec(t);
  if (sep) { out.episode = +sep[1]; out.kind = out.kind || 'series'; t = t.slice(0, sep.index); }
  const sxe = SXEX_RE.exec(t);
  if (sxe) { out.season = +sxe[1]; out.episode = +sxe[2]; out.kind = 'series'; }
  const s = SEASON_RE.exec(t) || SEASON_AFTER_RE.exec(t);
  if (s) { out.season = +s[1]; out.kind = 'series'; }
  const e = EPISODE_RE.exec(t) || EPISODE_BEFORE_RE.exec(t);
  if (e) { out.episode = +e[1]; out.kind = out.kind || 'series'; }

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

const CYR: Record<string, string> = {
  а: 'a', б: 'b', в: 'v', г: 'g', д: 'd', е: 'e', ё: 'e', ж: 'zh', з: 'z', и: 'i', й: 'y', к: 'k', л: 'l', м: 'm', н: 'n',
  о: 'o', п: 'p', р: 'r', с: 's', т: 't', у: 'u', ф: 'f', х: 'kh', ц: 'ts', ч: 'ch', ш: 'sh', щ: 'shch', ъ: '', ы: 'y',
  ь: '', э: 'e', ю: 'yu', я: 'ya', і: 'i', ї: 'yi', є: 'ye', ґ: 'g', ў: 'u',
};

/** Lower-case, accent-free, Latin-transliterated form for comparing names across scripts. */
export function normalize(s: string): string {
  // Transliterate before stripping accents: NFD would turn й into и + breve.
  return String(s || '').toLowerCase().replace(/[а-яёіїєґў]/g, (c) => CYR[c] ?? c)
    .normalize('NFD').replace(/[̀-ͯ]/g, '')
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

/** Name match that also demands the two names have the same words: "Prosti menya" ≠ "Prosti menya mama". */
export function nameScore(candidate: string, query: string): number {
  const c = normalize(candidate).split(' ').filter(Boolean), q = normalize(query).split(' ').filter(Boolean);
  return similarity(candidate, query) * Math.min(coverage(c, q), coverage(q, c));
}

export interface Evidence { years: number[]; words: string[] }

/** Years and distinctive words (names) from the guide's description, for checking candidates. */
export function evidence(desc: string | undefined): Evidence {
  const text = String(desc || '');
  const years: number[] = [];
  const re = /(?:^|[\s(,])((?:19[3-9]|20[0-4])\d)(?=$|[\s),.;г])/g;
  let m: RegExpExecArray | null;
  while ((m = re.exec(text))) if (years.indexOf(+m[1]) < 0) years.push(+m[1]);
  const words = normalize(text).split(' ').filter((w) => w.length >= 3);
  return { years, words: words.filter((w, i) => words.indexOf(w) === i) };
}

/** Consonant skeleton of a name, stable across scripts: Батиста/Bautista btst, Доуз/Dowse ds. */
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

// TV programmes (news, talk, games, sport, worship etc.) live in TV-guide data, not film databases.
// (`\\b` does not see Cyrillic letters as word characters, hence the explicit lookahead.)
const E = '(?![a-zа-яё])';
const SHOW_RE = new RegExp('(новост|вести' + E + '|время' + E + '|ток-шоу|телеигр|виктори|шоу' + E + '|выпуск|прямой эфир|прямая линия|матч' + E + '|чемпионат|лиг[аи]' + E + '|турнир|кубок|концерт|репортаж|доброе утро|утро' + E + '|ведущ|проповед|богослуж|литурги|молебен|погода|news' + E + '|talk show|game show|live' + E + '|weather|magazin|nachrichten|journal' + E + '|știri)', 'i');

/** Film / series / TV programme, from the guide's own signals; undefined when unclear. */
export function classify(p: ParsedTitle, title: string, desc?: string): Kind | undefined {
  if (p.kind) return p.kind;
  const firstSentence = String(desc || '').split(/[.!?]\s/)[0];
  // The guide often says what it is: "познавательная программа рассказывает...", "телепередача", "цикл программ".
  const SAYS_PROGRAMME = /(познавательн|развлекательн|информационн|документальн|авторск|кулинарн|музыкальн|научно-популярн|телевизионн|аналитическ|публицистическ)\S*\s+(программ|передач|проект|шоу)|телепередач|телепрограмм|цикл\s+(программ|передач)|ток-шоу|реалити/i;
  return SHOW_RE.test(title) || SHOW_RE.test(firstSentence) || SAYS_PROGRAMME.test(String(desc || '')) ? 'show' : undefined;
}

// Genre words in guide descriptions and in database genres, per hint.
export const GENRE_RE: Record<'animation' | 'documentary', RegExp> = {
  animation: /мульт|анимаци|анимацион|animated|animation|cartoon|zeichentrick|desene animate/i,
  documentary: /документал|documentar|dokumentar|docu/i,
};
/** Genre hint from the description's first sentence, when the title has no prefix. */
export function genreFromText(text: string): 'animation' | 'documentary' | undefined {
  const first = String(text || '').split(/[.!?]\s/)[0];
  return GENRE_RE.animation.test(first) ? 'animation' : GENRE_RE.documentary.test(first) ? 'documentary' : undefined;
}
