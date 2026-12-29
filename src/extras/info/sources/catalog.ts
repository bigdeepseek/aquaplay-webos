// The add-on protocol that Cinemeta and the TMDB bridge both speak: catalog/<kind>/<id>/search=<text>.json
// for a search, meta/<kind>/<id>.json for one work.
import type { Kind } from '../title.ts';
import { list, yearOf, type Candidate, type Details, type Facts, type Fetch } from './source.ts';

interface Meta {
  id: string; name: string; type: string; releaseInfo?: string; year?: string; poster?: string; background?: string;
  description?: string; genres?: string[]; genre?: string[]; imdbRating?: string; runtime?: string; cast?: string[]; director?: string[] | string;
  links?: { category: string; name: string }[];
}

/** Films and series by name; `ids` drops anything that is not a work of this service. */
export async function searchCatalogs(get: Fetch, base: string, catalog: string, query: string, src: string, ids: RegExp, kind?: Kind): Promise<Candidate[]> {
  const kinds: Kind[] = kind && kind !== 'show' ? [kind] : ['series', 'movie'];
  const found = await Promise.all(kinds.map((k) => get(`${base}/catalog/${k}/${catalog}/search=${encodeURIComponent(query)}.json`).then(
    (r) => ((r as { metas?: Meta[] }).metas || []).map((m, pos): Candidate => {
      const years = String(m.releaseInfo || m.year || '');
      return { imdb: m.id, name: m.name, year: yearOf(years), kind: k, poster: m.poster, src, pos, ongoing: k === 'series' && /\d{4}\s*[-\u2013]\s*$/.test(years) };
    }), () => [] as Candidate[])));
  return found.flat().filter((c) => ids.test(c.imdb));
}

export const getMeta = async (get: Fetch, base: string, kind: Kind, id: string): Promise<Meta | null> =>
  ((await get(`${base}/meta/${kind === 'movie' ? 'movie' : 'series'}/${id}.json`)) as { meta?: Meta } | null)?.meta || null;

const linked = (m: Meta, category: RegExp) => (m.links || []).filter((l) => category.test(l.category)).map((l) => l.name);
const first = (a: string[], b: string[]) => (a.length ? a : b);
const people = (m: Meta) => ({ cast: first(list(m.cast), linked(m, /^cast$/i)), director: first(list(m.director), linked(m, /^director/i)) });
const genres = (m: Meta) => m.genres || m.genre || linked(m, /^genres?$/i);

export const factsOf = (m: Meta | null): Facts => { const p = m ? people(m) : { cast: [], director: [] }; return { people: [...p.cast, ...p.director], genres: m ? genres(m) : [] }; };

export function cardOf(m: Meta, kind: Kind, lang: string, source: string): Details {
  const { cast, director } = people(m);
  return {
    imdb: m.id, kind, name: m.name, year: m.releaseInfo || m.year, rating: Number(m.imdbRating) > 0 ? m.imdbRating : undefined, runtime: m.runtime || undefined,
    genres: genres(m), plot: m.description || undefined, plotLang: m.description ? lang : undefined,
    cast: cast.slice(0, 8), director: director.slice(0, 2), poster: m.poster, background: m.background, source: [source],
  };
}
