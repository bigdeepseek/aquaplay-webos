// Cinemeta (a public, IMDb-based metadata service at strem.io): finds films and series by name in many
// scripts; poster, rating, cast, IMDb id. Its texts are English, so Wikipedia and Wikidata localize the card.
import { misspelt, nameScore } from '../title.ts';
import { cardOf, factsOf, getMeta, searchCatalogs } from './catalog.ts';
import { blank, type Candidate, type Details, type Source } from './source.ts';
import { genresIn, translatePlot } from './translate.ts';
import { localName, wikiLocalized, type Localized } from './wikidata.ts';

const BASE = 'https://v3-cinemeta.strem.io';
const IDS = /^tt\d+$/;

/** The guide misspelt this work's name: fine for finding it, not for its card. */
const slipped = (c: Candidate, title: string): boolean => {
  const names = [c.name].concat(c.names || []);
  return names.some((n) => misspelt(n, title)) && !names.some((n) => nameScore(n, title) >= 0.99);
};

/** Wikipedia's words where it has them, else the guide's own title, the genre dictionary and a marked machine translation. */
async function localize(d: Details, loc: Localized, lang: string, guideTitle: string | undefined, translated: (text: string, from: string) => Promise<boolean>): Promise<boolean> {
  const own = loc.plotLang === lang;
  const name = localName(loc.name, own ? loc.plot : undefined) || guideTitle;
  if (name && name !== d.name) { d.originalName = d.name; d.name = name; }
  d.genres = loc.genres?.length ? loc.genres : genresIn(d.genres, lang) || d.genres;
  if (loc.cast?.length) d.cast = loc.cast;
  if (loc.director?.length) d.director = loc.director;
  let whole = true;
  if (loc.plot && own) { d.plot = loc.plot; d.plotLang = lang; }
  else if (d.plot) whole = await translated(loc.plot && loc.plotLang === 'en' ? loc.plot : d.plot, d.plotLang || 'en');
  if (loc.wikidata) d.source.push('Wikidata', 'Wikipedia');
  return whole;
}

export const cinemeta: Source = {
  id: 'cinemeta', ids: IDS,
  search: (get, query, _lang, kind) => searchCatalogs(get, BASE, 'top', query, 'cinemeta', IDS, kind),
  facts: async (get, c) => factsOf(await getMeta(get, BASE, c.kind, c.imdb)),
  card: async ({ get, candidate: c, lang, guideTitle }) => {
    let whole = true;
    const missing = () => { whole = false; return null; }, en = lang === 'en';
    const localized = en ? null : wikiLocalized(get, c.imdb, lang).catch(missing);
    const meta = await getMeta(get, BASE, c.kind, c.imdb).catch(missing);
    const card = meta ? cardOf(meta, c.kind, 'en', 'Cinemeta') : blank(c, []);
    if (en) return { card, whole };
    const title = c.sure && guideTitle && !slipped(c, guideTitle) ? guideTitle : undefined;
    const done = await localize(card, (await localized) || {}, lang, title, (text, from) => translatePlot(get, card, text, from, lang));
    return { card, whole: whole && done };
  },
};
