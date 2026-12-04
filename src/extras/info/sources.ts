// Keyless public metadata services:
//  - Cinemeta (a public, IMDb-based metadata service at strem.io): finds
//    films/series by name in many scripts; poster, rating, cast, episodes, IMDb id.
//  - Wikidata + Wikipedia: the title, genres and plot in the interface language.
// Only the searched title (or an IMDb id) leaves the TV.
import type { Kind } from './title.ts';

export interface Candidate {
  imdb: string;            // IMDb id, or "wd:Q..." for Wikidata items without one (TV programmes)
  name: string; year?: number; kind: Kind; poster?: string; src?: 'cinemeta' | 'wikidata' | 'tmdb'; pos?: number;
  ongoing?: boolean;                   // a series still airing ("2026–")
  article?: string; about?: string;   // Wikipedia article URL and Wikidata description (TV programmes)
  background?: string;
  logo?: string; photo?: string;      // Wikidata logo (P154) and generic image (P18): last-resort pictures
}

export interface Details {
  imdb: string; kind: Kind;
  name: string; originalName?: string;
  year?: string; rating?: string; runtime?: string; genres: string[];
  plot?: string; plotLang?: string;
  cast: string[]; director: string[];
  poster?: string; background?: string;
  source: string[];      // attribution shown in the popup
  machine?: boolean;     // plot machine-translated into the interface language
}

export type Fetch = (url: string) => Promise<unknown>;

export const CINEMETA = 'https://v3-cinemeta.strem.io';
export const METAHUB = 'https://images.metahub.space';
// TMDB through "The Movie Database Addon", a public community API (its host supplies the
// TMDB key). Two mirrors; the language comes from AquaPlay's interface language.
export const TMDB_ADDONS = ['https://tmdb.elfhosted.com', 'https://94c8cb9f702d-tmdb-addon.baby-beamup.club'];
const tmdbLang = (l: string) => ({ en: 'en-US', ar: 'ar-SA', cs: 'cs-CZ', de: 'de-DE', el: 'el-GR', fa: 'fa-IR', he: 'he-IL', hi: 'hi-IN', id: 'id-ID', ja: 'ja-JP', ko: 'ko-KR', pt: 'pt-BR', ro: 'ro-RO', ru: 'ru-RU', sv: 'sv-SE', uk: 'uk-UA', vi: 'vi-VN', zh: 'zh-CN' } as Record<string, string>)[l] || `${l}-${l.toUpperCase()}`;
async function tmdbGet(get: Fetch, lang: string, path: string): Promise<unknown> {
  const cfg = encodeURIComponent(JSON.stringify({ language: tmdbLang(lang) }));
  let last: unknown;
  for (const base of TMDB_ADDONS) { try { return await get(`${base}/${cfg}/${path}`); } catch (e) { last = e; } }
  throw last;
}

const yearOf = (s: unknown) => { const m = /(\d{4})/.exec(String(s || '')); return m ? Number(m[1]) : undefined; };

interface CinemetaMeta {
  id: string; name: string; type: string; releaseInfo?: string; year?: string; poster?: string; background?: string;
  description?: string; genres?: string[]; genre?: string[]; imdbRating?: string; runtime?: string; cast?: string[]; director?: string[] | string;
  videos?: { season?: number; episode?: number; name?: string; title?: string }[];
}

export async function cinemetaSearch(get: Fetch, query: string, kind?: Kind): Promise<Candidate[]> {
  const kinds: Kind[] = kind && kind !== 'show' ? [kind] : ['series', 'movie'];
  const lists = await Promise.all(kinds.map((k) =>
    get(`${CINEMETA}/catalog/${k}/top/search=${encodeURIComponent(query)}.json`)
      .then((r) => ((r as { metas?: CinemetaMeta[] }).metas || []).map((m, pos) => ({ imdb: m.id, name: m.name, year: yearOf(m.releaseInfo || m.year), kind: k, poster: m.poster, src: 'cinemeta' as const, pos })))
      .catch(() => [] as Candidate[])));
  return ([] as Candidate[]).concat(...lists).filter((c) => /^tt\d+$/.test(c.imdb));
}

export async function cinemetaMeta(get: Fetch, kind: Kind, imdb: string): Promise<CinemetaMeta | null> {
  const r = (await get(`${CINEMETA}/meta/${kind}/${imdb}.json`).catch(() => null)) as { meta?: CinemetaMeta } | null;
  return (r && r.meta) || null;
}

const SPARQL = 'https://query.wikidata.org/sparql?format=json&query=';
type Row = Record<string, { value: string } | undefined>;
const sparql = async (get: Fetch, q: string): Promise<Row[]> =>
  (((await get(SPARQL + encodeURIComponent(q))) as { results?: { bindings?: Row[] } }).results?.bindings) || [];
const safeLang = (l: string) => (/^[a-z]{2,3}$/.test(l) ? l : 'en');
const esc = (s: string) => s.replace(/["\\]/g, ' ').slice(0, 120);
const split = (v?: { value: string }) => (v && v.value ? v.value.split('|').filter(Boolean) : []);

// Wikidata "instance of" classes that mean a series rather than a film.
const SERIES_CLASSES = ['Q5398426', 'Q1259759', 'Q581714', 'Q526877', 'Q15416', 'Q21191270', 'Q7724161', 'Q63952888'];

/** One query: Wikidata items found by name in `lang` that carry an IMDb title id. */
export async function wikidataSearch(get: Fetch, query: string, lang: string): Promise<Candidate[]> {
  const L = safeLang(lang);
  const rows = await sparql(get, `SELECT ?item ?imdb ?label ?desc (MIN(?d) AS ?date) (GROUP_CONCAT(DISTINCT STRAFTER(STR(?t), "entity/"); separator="|") AS ?types) WHERE {
    SERVICE wikibase:mwapi { bd:serviceParam wikibase:endpoint "www.wikidata.org"; wikibase:api "EntitySearch"; mwapi:search "${esc(query)}"; mwapi:language "${L}"; mwapi:limit "10". ?item wikibase:apiOutputItem mwapi:item. }
    ?item wdt:P345 ?imdb FILTER(STRSTARTS(?imdb, "tt"))
    OPTIONAL { ?item wdt:P31 ?t } OPTIONAL { ?item wdt:P577 ?d }
    OPTIONAL { ?item rdfs:label ?label FILTER(LANG(?label) = "${L}") }
    OPTIONAL { ?item schema:description ?desc FILTER(LANG(?desc) = "${L}") }
  } GROUP BY ?item ?imdb ?label ?desc LIMIT 10`);
  return rows.map((r, pos) => {
    const types = split(r.types);
    const series = types.some((t) => SERIES_CLASSES.indexOf(t) >= 0) || /сериал|series|serie|serial|sitcom|show/i.test(r.desc?.value || '');
    return { imdb: r.imdb!.value, name: r.label?.value || query, year: yearOf(r.date?.value), kind: (series ? 'series' : 'movie') as Kind, src: 'wikidata' as const, pos };
  });
}

/** One query + one Wikipedia call: title, genres, director, cast and plot in `lang` (English as fallback). */
export async function wikiLocalized(get: Fetch, imdb: string, lang: string): Promise<Partial<Details> & { wikidata?: string }> {
  if (!/^tt\d+$/.test(imdb)) return {};
  const L = safeLang(lang);
  const labelled = (v: string, p: string) => `OPTIONAL { ?item wdt:${p} ?${v} . ?${v} rdfs:label ?${v}L FILTER(LANG(?${v}L) = "${L}") }`;
  const rows = await sparql(get, `SELECT ?item ?label ?enlabel ?article ?enarticle
    (GROUP_CONCAT(DISTINCT ?gL; separator="|") AS ?genres) (GROUP_CONCAT(DISTINCT ?dL; separator="|") AS ?dirs) (GROUP_CONCAT(DISTINCT ?cL; separator="|") AS ?cast) WHERE {
    ?item wdt:P345 "${imdb}" .
    OPTIONAL { ?item rdfs:label ?label FILTER(LANG(?label) = "${L}") }
    OPTIONAL { ?item rdfs:label ?enlabel FILTER(LANG(?enlabel) = "en") }
    OPTIONAL { ?article schema:about ?item ; schema:isPartOf <https://${L}.wikipedia.org/> }
    OPTIONAL { ?enarticle schema:about ?item ; schema:isPartOf <https://en.wikipedia.org/> }
    ${labelled('g', 'P136')} ${labelled('d', 'P57')} ${labelled('c', 'P161')}
  } GROUP BY ?item ?label ?enlabel ?article ?enarticle LIMIT 1`);
  const r = rows[0];
  if (!r) return {};
  const out: Partial<Details> & { wikidata?: string } = {
    wikidata: r.item?.value.split('/').pop(),
    name: r.label?.value || r.enlabel?.value,
    genres: split(r.genres).slice(0, 4), director: split(r.dirs).slice(0, 2), cast: split(r.cast).slice(0, 6),
  };
  const article = r.article?.value || (L !== 'en' ? '' : r.enarticle?.value) || '';
  const m = /^https:\/\/([a-z-]+)\.wikipedia\.org\/wiki\/(.+)$/.exec(article);
  if (m) {
    const sum = (await get(`https://${m[1]}.wikipedia.org/api/rest_v1/page/summary/${m[2]}`).catch(() => null)) as { extract?: string } | null;
    if (sum && sum.extract) { out.plot = sum.extract; out.plotLang = m[1]; }
  }
  return out;
}

export function fromCinemeta(m: CinemetaMeta, kind: Kind): Details {
  const director = Array.isArray(m.director) ? m.director : m.director ? [m.director] : [];
  return {
    imdb: m.id, kind, name: m.name, year: m.releaseInfo || m.year, rating: m.imdbRating && m.imdbRating !== '0' ? m.imdbRating : undefined,
    runtime: m.runtime, genres: m.genres || m.genre || [], plot: m.description, plotLang: m.description ? 'en' : undefined,
    cast: (m.cast || []).slice(0, 6), director, poster: m.poster, background: m.background, source: ['Cinemeta'],
  };
}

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

// Cinemeta's genres are English words from a short fixed list.
const GENRES: Record<string, Record<string, string>> = {
  ru: { Action: 'боевик', Adventure: 'приключения', Animation: 'мультфильм', Biography: 'биография', Comedy: 'комедия', Crime: 'криминал', Documentary: 'документальный', Drama: 'драма', Family: 'семейный', Fantasy: 'фэнтези', History: 'история', Horror: 'ужасы', Music: 'музыка', Musical: 'мюзикл', Mystery: 'детектив', Romance: 'мелодрама', 'Sci-Fi': 'фантастика', 'Science Fiction': 'фантастика', Sport: 'спорт', Thriller: 'триллер', War: 'военный', Western: 'вестерн', Reality: 'реалити-шоу', 'Reality-TV': 'реалити-шоу', 'Talk-Show': 'ток-шоу', 'Game-Show': 'игровое шоу', News: 'новости', Kids: 'детский', 'Action & Adventure': 'боевик, приключения', 'Sci-Fi & Fantasy': 'фантастика, фэнтези', 'War & Politics': 'война и политика', Soap: 'мыльная опера' },
  uk: { Action: 'бойовик', Adventure: 'пригоди', Animation: 'анімація', Comedy: 'комедія', Crime: 'кримінал', Documentary: 'документальний', Drama: 'драма', Family: 'сімейний', Fantasy: 'фентезі', History: 'історія', Horror: 'жахи', Mystery: 'детектив', Romance: 'мелодрама', 'Sci-Fi': 'фантастика', Thriller: 'трилер', War: 'військовий', Western: 'вестерн' },
  de: { Action: 'Action', Adventure: 'Abenteuer', Animation: 'Animation', Comedy: 'Komödie', Crime: 'Krimi', Documentary: 'Dokumentarfilm', Drama: 'Drama', Family: 'Familie', Fantasy: 'Fantasy', History: 'Historie', Horror: 'Horror', Mystery: 'Mystery', Romance: 'Liebesfilm', 'Sci-Fi': 'Science-Fiction', Thriller: 'Thriller', War: 'Kriegsfilm', Western: 'Western' },
  ro: { Action: 'acțiune', Adventure: 'aventură', Animation: 'animație', Comedy: 'comedie', Crime: 'crimă', Documentary: 'documentar', Drama: 'dramă', Family: 'familie', Fantasy: 'fantezie', History: 'istoric', Horror: 'horror', Mystery: 'mister', Romance: 'romantic', 'Sci-Fi': 'SF', Thriller: 'thriller', War: 'război', Western: 'western' },
};

/** English genre names in `lang`; null when some are not in the dictionary. */
export function genresIn(genres: string[], lang: string): string[] | null {
  const d = GENRES[lang];
  if (!d) return null;
  const out = genres.map((g) => d[g]);
  return out.every(Boolean) ? out : null;
}

// Wikidata classes of TV programmes (programme, news, talk show, game show, reality, religious etc.).
const SHOW_CLASSES = ['Q15416', 'Q1358344', 'Q622812', 'Q1186616', 'Q182415', 'Q2297927', 'Q7725310', 'Q24634210'];

/** One query: TV programmes (and works) by name in `lang`, IMDb id not required. */
export async function wikidataShows(get: Fetch, query: string, lang: string): Promise<Candidate[]> {
  const L = safeLang(lang);
  const rows = await sparql(get, `SELECT ?item ?label ?desc ?img ?logo ?article ?imdb (GROUP_CONCAT(DISTINCT STRAFTER(STR(?cls), "entity/"); separator="|") AS ?types) WHERE {
    SERVICE wikibase:mwapi { bd:serviceParam wikibase:endpoint "www.wikidata.org"; wikibase:api "EntitySearch"; mwapi:search "${esc(query)}"; mwapi:language "${L}"; mwapi:limit "10". ?item wikibase:apiOutputItem mwapi:item. }
    ?item wdt:P31 ?cls . VALUES ?cls { ${SHOW_CLASSES.concat(SERIES_CLASSES).map((c) => 'wd:' + c).join(' ')} }
    OPTIONAL { ?item rdfs:label ?label FILTER(LANG(?label) = "${L}") }
    OPTIONAL { ?item schema:description ?desc FILTER(LANG(?desc) = "${L}") }
    OPTIONAL { ?item wdt:P18 ?img } OPTIONAL { ?item wdt:P154 ?logo }
    OPTIONAL { ?item wdt:P345 ?imdb FILTER(STRSTARTS(?imdb, "tt")) }
    OPTIONAL { ?article schema:about ?item ; schema:isPartOf <https://${L}.wikipedia.org/> }
  } GROUP BY ?item ?label ?desc ?img ?logo ?article ?imdb LIMIT 10`);
  return rows.map((r, pos) => {
    const types = split(r.types);
    const show = types.some((x) => SHOW_CLASSES.indexOf(x) >= 0);
    const commons = (v?: { value: string }) => (v && v.value ? v.value.replace(/^http:/, 'https:') + '?width=500' : undefined);
    // With an IMDb id, the image service Cinemeta uses (metahub) has a proper poster and background.
    const tt = r.imdb?.value;
    return { imdb: 'wd:' + r.item!.value.split('/').pop(), name: r.label?.value || query, kind: (show ? 'show' : 'series') as Kind,
      poster: tt ? `${METAHUB}/poster/medium/${tt}/img` : undefined, background: tt ? `${METAHUB}/background/medium/${tt}/img` : undefined,
      logo: commons(r.logo), photo: commons(r.img),
      src: 'wikidata' as const, pos, article: r.article?.value, about: r.desc?.value };
  });
}

/**
 * A TV programme's card from Wikipedia (intro + picture) in the interface language.
 * Picture order: Cinemeta poster (IMDb), then Wikipedia's lead picture (editor-chosen, usually the
 * programme's logo or title card), then Wikidata logo, then Wikidata's generic image.
 */
export async function showDetails(get: Fetch, c: Candidate): Promise<Details & { partial?: boolean }> {
  const d: Details & { partial?: boolean } = { imdb: c.imdb, kind: c.kind, name: c.name, genres: c.about ? [c.about] : [], cast: [], director: [], poster: c.poster, background: c.background, source: ['Wikidata'] };
  const m = /^https:\/\/([a-z-]+)\.wikipedia\.org\/wiki\/(.+)$/.exec(c.article || '');
  let lead: string | undefined;
  if (m) {
    const s = (await get(`https://${m[1]}.wikipedia.org/api/rest_v1/page/summary/${m[2]}`).catch(() => { d.partial = true; return null; })) as { extract?: string; originalimage?: { source: string }; thumbnail?: { source: string } } | null;
    if (s && s.extract) { d.plot = s.extract; d.plotLang = m[1]; d.source.push('Wikipedia'); }
    const pic = s && (s.thumbnail || s.originalimage);
    lead = pic && pic.source ? pic.source : undefined;
  }
  d.poster = d.poster || lead || c.logo || c.photo;
  return d;
}

interface TmdbMeta extends CinemetaMeta { links?: { category: string; name: string }[]; imdb_id?: string | null }

/** TMDB search (films and series) in the interface language. */
export async function tmdbSearch(get: Fetch, query: string, lang: string, kind?: Kind): Promise<Candidate[]> {
  const kinds: Kind[] = kind && kind !== 'show' ? [kind] : ['series', 'movie'];
  const lists = await Promise.all(kinds.map(async (k) => {
    const r = (await tmdbGet(get, lang, `catalog/${k}/tmdb.search/search=${encodeURIComponent(query)}.json`)) as { metas?: TmdbMeta[] };
    return (r.metas || []).filter((m) => /^tmdb:\d+$/.test(m.id)).map((m, pos) => ({
      imdb: m.id, name: m.name, year: yearOf(m.releaseInfo || m.year), kind: k, poster: m.poster, src: 'tmdb' as const, pos,
      ongoing: k === 'series' && /\d{4}\s*[-–]\s*$/.test(String(m.releaseInfo || m.year || '')),
    }));
  }));
  return ([] as Candidate[]).concat(...lists);
}

const linked = (m: TmdbMeta, cat: RegExp) => (m.links || []).filter((l) => cat.test(l.category)).map((l) => l.name);

/** A TMDB card, already in the interface language. */
export async function tmdbDetails(get: Fetch, c: Candidate, lang: string): Promise<Details | null> {
  const r = (await tmdbGet(get, lang, `meta/${c.kind === 'movie' ? 'movie' : 'series'}/${c.imdb}.json`)) as { meta?: TmdbMeta };
  const m = r && r.meta;
  if (!m) return null;
  const rating = m.imdbRating && Number(m.imdbRating) > 0 ? m.imdbRating : undefined;
  return {
    imdb: c.imdb, kind: c.kind, name: m.name || c.name, year: m.releaseInfo || m.year, rating, runtime: m.runtime || undefined,
    genres: m.genres || m.genre || linked(m, /^genres?$/i), plot: m.description || undefined, plotLang: m.description ? lang : undefined,
    cast: (m.cast && m.cast.length ? m.cast : linked(m, /^cast$/i)).slice(0, 8), director: (Array.isArray(m.director) ? m.director : m.director ? [m.director] : linked(m, /^director/i)).slice(0, 2),
    poster: m.poster || c.poster, background: m.background, source: ['TMDB'],
  };
}

/** People (cast + director) of a TMDB candidate, to check against the guide's description. */
export async function tmdbPeople(get: Fetch, c: Candidate, lang: string): Promise<string[]> {
  const d = await tmdbDetails(get, c, lang);
  return d ? d.cast.concat(d.director) : [];
}
