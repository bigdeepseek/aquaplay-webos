// Wikidata and Wikipedia: every name of a work, and its title, genres and plot in the interface language;
// TV programmes too, which film databases do not have. Only the searched title (or an IMDb id) leaves the TV.
import { everyWord, literal } from '../../../languages.ts';
import type { Kind } from '../title.ts';
import { yearOf, type Candidate, type Details, type Fetch, type Source } from './source.ts';

const API = 'https://www.wikidata.org/w/api.php?format=json&formatversion=2&origin=*&';
type Text = { value: string };
interface Claim { rank?: string; mainsnak: { datavalue?: { value: string | { id?: string; time?: string } } } }
export interface Item {
  id: string; labels?: Record<string, Text>; descriptions?: Record<string, Text>; aliases?: Record<string, Text[]>;
  claims?: Record<string, Claim[]>; sitelinks?: Record<string, { title: string }>;
}
interface Page { index?: number; revisions?: { slots: { main: { content: string } } }[] }
interface Answer { error?: { code?: string }; query?: { pages?: Page[] }; entities?: Record<string, Item> }

/** A refusal comes as a normal answer with an error in it: it must not pass for "nothing found". */
const api = async (get: Fetch, params: Record<string, string>): Promise<Answer> => {
  const answer = (await get(API + Object.keys(params).map((k) => k + '=' + encodeURIComponent(params[k])).join('&'))) as Answer;
  if (answer.error) throw new Error('Wikidata: ' + answer.error.code);
  return answer;
};
/** The items a search finds, whole and in its order. One request: Wikidata allows only so many a minute. */
const find = async (get: Fetch, search: Record<string, string>): Promise<Item[]> =>
  ((await api(get, { action: 'query', prop: 'revisions', rvprop: 'content', rvslots: 'main', ...search })).query?.pages || [])
    .sort((a, b) => (a.index || 0) - (b.index || 0)).filter((p) => p.revisions).map((p) => JSON.parse(p.revisions![0].slots.main.content) as Item);
const byName = (get: Fetch, query: string, lang: string) => find(get, { generator: 'wbsearch', gwbstype: 'item', gwbslimit: '10', gwbslanguage: lang, gwbssearch: query.slice(0, 120) });
const byImdb = (get: Fetch, imdb: string[]) => find(get, { generator: 'search', gsrlimit: '20', gsrsearch: 'haswbstatement:' + imdb.map((i) => 'P345=' + i).join('|') });
/** What these items are called in `lang`; those without a name in it are left out. */
const labelsOf = async (get: Fetch, ids: string[], lang: string): Promise<Record<string, string>> => {
  const out: Record<string, string> = {};
  if (!ids.length) return out;
  const found = (await api(get, { action: 'wbgetentities', props: 'labels', languages: lang, ids: ids.join('|') })).entities || {};
  for (const id of ids) { const name = found[id]?.labels?.[lang]?.value; if (name) out[id] = name; }
  return out;
};

/** An item's values of a property: the preferred ones when it has any, never the deprecated. */
const values = (item: Item, property: string): string[] => {
  const all = item.claims?.[property] || [], best = all.filter((c) => c.rank === 'preferred');
  return (best.length ? best : all.filter((c) => c.rank !== 'deprecated')).map((c) => c.mainsnak.datavalue?.value)
    .map((v) => (typeof v === 'string' ? v : v?.id || v?.time || '')).filter(Boolean);
};
const imdbOf = (item: Item): string | undefined => values(item, 'P345').filter((v) => /^tt\d+$/.test(v))[0];
const articleIn = (item: Item, lang: string): string | undefined => {
  const title = item.sitelinks?.[lang + 'wiki']?.title;
  return title && `https://${lang}.wikipedia.org/wiki/${encodeURIComponent(title.replace(/ /g, '_'))}`;
};
const safeLang = (l: string) => (/^[a-z]{2,3}$/.test(l) ? l : 'en');
const isOne = (types: string[], classes: string[]) => types.some((t) => classes.indexOf(t) >= 0);

// Wikidata "instance of" classes that mean a series rather than a film.
const SERIES_WORDS = new RegExp(everyWord('series').concat('sitcom', 'show').map(literal).join('|'), 'iu');
const SERIES_CLASSES = ['Q5398426', 'Q1259759', 'Q581714', 'Q526877', 'Q15416', 'Q21191270', 'Q7724161', 'Q63952888'];

/** Items found by name in `lang` that carry an IMDb title id. */
async function wikidataSearch(get: Fetch, query: string, lang: string): Promise<Candidate[]> {
  const L = safeLang(lang);
  return (await byName(get, query, L)).filter(imdbOf).map((item, pos) => {
    const series = isOne(values(item, 'P31'), SERIES_CLASSES) || SERIES_WORDS.test(item.descriptions?.[L]?.value || '');
    return { imdb: imdbOf(item)!, name: item.labels?.[L]?.value || query, year: yearOf(values(item, 'P577').sort()[0]), kind: (series ? 'series' : 'movie') as Kind, src: 'wikidata', pos };
  });
}

/** Every name Wikidata knows for these IMDb ids in `langs` (titles, short and unofficial names), and how well known each is. */
export async function wikidataNames(get: Fetch, ids: string[], langs: string[]): Promise<Record<string, { names: string[]; known: number }>> {
  const tt = ids.filter((i) => /^tt\d+$/.test(i)), out: Record<string, { names: string[]; known: number }> = {};
  if (!tt.length) return out;
  for (const item of await byImdb(get, tt)) {
    const names = langs.flatMap((l) => [item.labels?.[l]].concat(item.aliases?.[l] || [])).map((n) => n?.value || '').filter(Boolean);
    const known = Object.keys(item.sitelinks || {}).length;
    for (const id of values(item, 'P345')) if (!out[id] || out[id].known < known) out[id] = { names, known };
  }
  return out;
}

interface Summary { extract?: string; originalimage?: { source: string }; thumbnail?: { source: string } }
/** An article's introduction and lead picture; undefined when there is no article. */
const summary = async (get: Fetch, article = ''): Promise<(Summary & { lang: string }) | undefined> => {
  const m = /^https:\/\/([a-z-]+)\.wikipedia\.org\/wiki\/(.+)$/.exec(article);
  return m ? { ...((await get(`https://${m[1]}.wikipedia.org/api/rest_v1/page/summary/${m[2]}`)) as Summary), lang: m[1] } : undefined;
};

/** How Wikipedia's articles in `lang` open that have these very words in them. */
export async function openings(get: Fetch, words: string, lang: string): Promise<string[]> {
  const found = (await get(`https://${safeLang(lang)}.wikipedia.org/w/api.php?format=json&formatversion=2&origin=*&action=query&generator=search&gsrlimit=3&prop=extracts&exintro=1&explaintext=1&exchars=300&gsrsearch=${encodeURIComponent(`"${words}"`)}`)) as { query?: { pages?: { extract?: string }[] } };
  return (found.query?.pages || []).map((p) => p.extract || '');
}

export type Localized = Partial<Details> & { wikidata?: string };
/** Title, genres, director, cast and plot in `lang` (English as fallback). */
export async function wikiLocalized(get: Fetch, imdb: string, lang: string): Promise<Localized> {
  if (!/^tt\d+$/.test(imdb)) return {};
  const L = safeLang(lang);
  const item = (await byImdb(get, [imdb]))[0];
  if (!item) return {};
  const genres = values(item, 'P136').slice(0, 10), director = values(item, 'P57').slice(0, 5), cast = values(item, 'P161').slice(0, 20);
  const [label, s] = await Promise.all([
    labelsOf(get, genres.concat(director, cast).filter((x, i, a) => a.indexOf(x) === i), L),
    summary(get, articleIn(item, L)).catch(() => undefined),
  ]);
  const labels = (ids: string[], most: number) => ids.map((id) => label[id]).filter(Boolean).slice(0, most);
  const out: Localized = { wikidata: item.id, name: item.labels?.[L]?.value || item.labels?.en?.value, genres: labels(genres, 4), director: labels(director, 2), cast: labels(cast, 6) };
  if (s && s.extract) { out.plot = s.extract; out.plotLang = s.lang; }
  return out;
}

// Wikidata classes of TV programmes (programme, news, talk show, game show, reality etc.).
const SHOW_CLASSES = ['Q15416', 'Q1358344', 'Q622812', 'Q1186616', 'Q182415', 'Q2297927', 'Q7725310', 'Q24634210'];

const commons = (file?: string) => (file ? `https://commons.wikimedia.org/wiki/Special:FilePath/${encodeURIComponent(file)}?width=500` : undefined);
/** TV programmes (and works) by name in `lang`, IMDb id not required. */
async function wikidataShows(get: Fetch, query: string, lang: string): Promise<Candidate[]> {
  const L = safeLang(lang), known = SHOW_CLASSES.concat(SERIES_CLASSES);
  return (await byName(get, query, L)).filter((item) => isOne(values(item, 'P31'), known)).map((item, pos) => {
    // With an IMDb id, the image service Cinemeta uses (metahub) has a proper poster and background.
    const tt = imdbOf(item), picture = (what: string) => (tt ? `https://images.metahub.space/${what}/medium/${tt}/img` : undefined);
    return { imdb: 'wd:' + item.id, name: item.labels?.[L]?.value || query, kind: (isOne(values(item, 'P31'), SHOW_CLASSES) ? 'show' : 'series') as Kind, src: 'wikidata', pos,
      poster: picture('poster'), background: picture('background'), logo: commons(values(item, 'P154')[0]), photo: commons(values(item, 'P18')[0]),
      article: articleIn(item, L), about: item.descriptions?.[L]?.value };
  });
}

/**
 * A TV programme's card from Wikipedia (intro + picture) in the interface language.
 * Picture order: Cinemeta poster (IMDb), then Wikipedia's lead picture (editor-chosen, usually the
 * programme's logo or title card), then Wikidata logo, then Wikidata's generic image.
 */
export async function showDetails(get: Fetch, c: Candidate): Promise<Details & { partial?: boolean }> {
  const d: Details & { partial?: boolean } = { imdb: c.imdb, kind: c.kind, name: c.name, genres: c.about ? [c.about] : [], cast: [], director: [], poster: c.poster, background: c.background, source: ['Wikidata'] };
  const s = await summary(get, c.article).catch(() => { d.partial = true; return undefined; });
  if (s && s.extract) { d.plot = s.extract; d.plotLang = s.lang; d.source.push('Wikipedia'); }
  const lead = (s?.thumbnail || s?.originalimage)?.source;
  d.poster = d.poster || lead || c.logo || c.photo;
  return d;
}

/** Wikipedia names the work the way the audience knows it; Wikidata labels may differ or carry "(film)". */
export function localName(label: string | undefined, plot: string | undefined): string | undefined {
  // To its own closing mark: a title can hold another quote.
  const q = /^\s*(?:«([^»]{1,80})»|„([^“”"]{1,80})[“”"]|“([^”]{1,80})”|"([^"]{1,80})"|『([^』]{1,80})』|「([^」]{1,80})」|《([^》]{1,80})》)/.exec(plot || '');
  if (q) return q.slice(1).filter(Boolean)[0].replace(/[\u0300-\u036f\u0591-\u05bd\u064b-\u0652]/g, '').trim();   // reading aids: stress, vowel points
  return label ? label.replace(/\s*\([^)]*\)\s*$/, '').trim() : undefined;
}

export const wikidata: Source = { id: 'wikidata', search: wikidataSearch };

export const programmes: Source = {
  id: 'programmes', ids: /^wd:/, search: wikidataShows,
  card: async ({ get, candidate }) => {
    const { partial, ...card } = await showDetails(get, candidate);
    return { card: { ...card, name: localName(card.name, card.plot) || card.name }, whole: !partial };
  },
};
