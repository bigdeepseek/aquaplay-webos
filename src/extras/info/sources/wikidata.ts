// Wikidata and Wikipedia: every name of a work, and its title, genres and plot in the interface language;
// TV programmes too, which film databases do not have. Only the searched title (or an IMDb id) leaves the TV.
import { everyWord, literal } from '../../../languages.ts';
import type { Kind } from '../title.ts';
import { yearOf, type Candidate, type Details, type Fetch, type Source } from './source.ts';

const SPARQL = 'https://query.wikidata.org/sparql?format=json&query=';
type Row = Record<string, { value: string } | undefined>;
const sparql = async (get: Fetch, q: string): Promise<Row[]> =>
  (((await get(SPARQL + encodeURIComponent(q))) as { results?: { bindings?: Row[] } }).results?.bindings) || [];
const safeLang = (l: string) => (/^[a-z]{2,3}$/.test(l) ? l : 'en');
const esc = (s: string) => s.replace(/["\\]/g, ' ').slice(0, 120);
const byName = (query: string, lang: string) => `SERVICE wikibase:mwapi { bd:serviceParam wikibase:endpoint "www.wikidata.org"; wikibase:api "EntitySearch"; mwapi:search "${esc(query)}"; mwapi:language "${lang}"; mwapi:limit "10". ?item wikibase:apiOutputItem mwapi:item. }`;
const inLang = (property: string, name: string, lang: string) => `OPTIONAL { ?item ${property} ?${name} FILTER(LANG(?${name}) = "${lang}") }`;
const articleIn = (name: string, lang: string) => `OPTIONAL { ?${name} schema:about ?item ; schema:isPartOf <https://${lang}.wikipedia.org/> }`;
const isOne = (types: string[], classes: string[]) => types.some((t) => classes.indexOf(t) >= 0);
const split = (v?: { value: string }) => (v && v.value ? v.value.split('|').filter(Boolean) : []);

const toCandidates = (rows: Row[], make: (r: Row, types: string[]) => Candidate): Candidate[] => rows.map((r, pos) => ({ ...make(r, split(r.types)), src: 'wikidata', pos }));

// Wikidata "instance of" classes that mean a series rather than a film.
const SERIES_WORDS = new RegExp(everyWord('series').concat('sitcom', 'show').map(literal).join('|'), 'iu');
const SERIES_CLASSES = ['Q5398426', 'Q1259759', 'Q581714', 'Q526877', 'Q15416', 'Q21191270', 'Q7724161', 'Q63952888'];

/** One query: Wikidata items found by name in `lang` that carry an IMDb title id. */
async function wikidataSearch(get: Fetch, query: string, lang: string): Promise<Candidate[]> {
  const L = safeLang(lang);
  const rows = await sparql(get, `SELECT ?item ?imdb ?label ?desc (MIN(?d) AS ?date) (GROUP_CONCAT(DISTINCT STRAFTER(STR(?t), "entity/"); separator="|") AS ?types) WHERE {
    ${byName(query, L)}
    ?item wdt:P345 ?imdb FILTER(STRSTARTS(?imdb, "tt"))
    OPTIONAL { ?item wdt:P31 ?t } OPTIONAL { ?item wdt:P577 ?d }
    ${inLang('rdfs:label', 'label', L)} ${inLang('schema:description', 'desc', L)}
  } GROUP BY ?item ?imdb ?label ?desc LIMIT 10`);
  return toCandidates(rows, (r, types) => {
    const series = isOne(types, SERIES_CLASSES) || SERIES_WORDS.test(r.desc?.value || '');
    return { imdb: r.imdb!.value, name: r.label?.value || query, year: yearOf(r.date?.value), kind: (series ? 'series' : 'movie') as Kind };
  });
}

/** Every name Wikidata knows for these IMDb ids in `langs` (titles, short and unofficial names), and how well known each is. */
export async function wikidataNames(get: Fetch, ids: string[], langs: string[]): Promise<Record<string, { names: string[]; known: number }>> {
  const tt = ids.filter((i) => /^tt\d+$/.test(i));
  if (!tt.length) return {};
  const rows = await sparql(get, `SELECT ?imdb (SAMPLE(?l) AS ?known) (GROUP_CONCAT(DISTINCT ?n; separator="|") AS ?names) WHERE {
    VALUES ?imdb { ${tt.map((i) => `"${i}"`).join(' ')} } ?item wdt:P345 ?imdb ; wikibase:sitelinks ?l .
    OPTIONAL { ?item rdfs:label|skos:altLabel ?n FILTER(LANG(?n) IN (${langs.map((l) => `"${l}"`).join(',')})) }
  } GROUP BY ?imdb`);
  const out: Record<string, { names: string[]; known: number }> = {};
  for (const r of rows) out[r.imdb!.value] = { names: split(r.names), known: Number(r.known?.value) || 0 };
  return out;
}

interface Summary { extract?: string; originalimage?: { source: string }; thumbnail?: { source: string } }
/** An article's introduction and lead picture; undefined when there is no article. */
const summary = async (get: Fetch, article = ''): Promise<(Summary & { lang: string }) | undefined> => {
  const m = /^https:\/\/([a-z-]+)\.wikipedia\.org\/wiki\/(.+)$/.exec(article);
  return m ? { ...((await get(`https://${m[1]}.wikipedia.org/api/rest_v1/page/summary/${m[2]}`)) as Summary), lang: m[1] } : undefined;
};

export type Localized = Partial<Details> & { wikidata?: string };
/** One query + one Wikipedia call: title, genres, director, cast and plot in `lang` (English as fallback). */
export async function wikiLocalized(get: Fetch, imdb: string, lang: string): Promise<Localized> {
  if (!/^tt\d+$/.test(imdb)) return {};
  const L = safeLang(lang);
  const labelled = (v: string, p: string) => `OPTIONAL { ?item wdt:${p} ?${v} . ?${v} rdfs:label ?${v}L FILTER(LANG(?${v}L) = "${L}") }`;
  const rows = await sparql(get, `SELECT ?item ?label ?enlabel ?article ?enarticle
    (GROUP_CONCAT(DISTINCT ?gL; separator="|") AS ?genres) (GROUP_CONCAT(DISTINCT ?dL; separator="|") AS ?dirs) (GROUP_CONCAT(DISTINCT ?cL; separator="|") AS ?cast) WHERE {
    ?item wdt:P345 "${imdb}" .
    ${inLang('rdfs:label', 'label', L)} ${inLang('rdfs:label', 'enlabel', 'en')}
    ${articleIn('article', L)} ${articleIn('enarticle', 'en')}
    ${labelled('g', 'P136')} ${labelled('d', 'P57')} ${labelled('c', 'P161')}
  } GROUP BY ?item ?label ?enlabel ?article ?enarticle LIMIT 1`);
  const r = rows[0];
  if (!r) return {};
  const out: Localized = {
    wikidata: r.item?.value.split('/').pop(),
    name: r.label?.value || r.enlabel?.value,
    genres: split(r.genres).slice(0, 4), director: split(r.dirs).slice(0, 2), cast: split(r.cast).slice(0, 6),
  };
  const article = r.article?.value || (L !== 'en' ? '' : r.enarticle?.value) || '';
  const s = await summary(get, article).catch(() => undefined);
  if (s && s.extract) { out.plot = s.extract; out.plotLang = s.lang; }
  return out;
}

// Wikidata classes of TV programmes (programme, news, talk show, game show, reality etc.).
const SHOW_CLASSES = ['Q15416', 'Q1358344', 'Q622812', 'Q1186616', 'Q182415', 'Q2297927', 'Q7725310', 'Q24634210'];

/** One query: TV programmes (and works) by name in `lang`, IMDb id not required. */
async function wikidataShows(get: Fetch, query: string, lang: string): Promise<Candidate[]> {
  const L = safeLang(lang);
  const rows = await sparql(get, `SELECT ?item ?label ?desc ?img ?logo ?article ?imdb (GROUP_CONCAT(DISTINCT STRAFTER(STR(?cls), "entity/"); separator="|") AS ?types) WHERE {
    ${byName(query, L)}
    ?item wdt:P31 ?cls . VALUES ?cls { ${SHOW_CLASSES.concat(SERIES_CLASSES).map((c) => 'wd:' + c).join(' ')} }
    ${inLang('rdfs:label', 'label', L)} ${inLang('schema:description', 'desc', L)}
    OPTIONAL { ?item wdt:P18 ?img } OPTIONAL { ?item wdt:P154 ?logo }
    OPTIONAL { ?item wdt:P345 ?imdb FILTER(STRSTARTS(?imdb, "tt")) }
    ${articleIn('article', L)}
  } GROUP BY ?item ?label ?desc ?img ?logo ?article ?imdb LIMIT 10`);
  return toCandidates(rows, (r, types) => {
    const show = isOne(types, SHOW_CLASSES);
    const commons = (v?: { value: string }) => (v && v.value ? v.value.replace(/^http:/, 'https:') + '?width=500' : undefined);
    // With an IMDb id, the image service Cinemeta uses (metahub) has a proper poster and background.
    const tt = r.imdb?.value;
    return { imdb: 'wd:' + r.item!.value.split('/').pop(), name: r.label?.value || query, kind: (show ? 'show' : 'series') as Kind,
      poster: tt ? `https://images.metahub.space/poster/medium/${tt}/img` : undefined, background: tt ? `https://images.metahub.space/background/medium/${tt}/img` : undefined,
      logo: commons(r.logo), photo: commons(r.img),
      article: r.article?.value, about: r.desc?.value };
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
