// What a lookup service is. A new one is one file with a Source in it and one line in index.ts.
import type { Kind } from '../title.ts';

export interface Candidate {
  imdb: string;            // IMDb id, or "wd:Q..." for Wikidata items without one (TV programmes)
  name: string; year?: number; kind: Kind; poster?: string; src?: string; pos?: number;
  names?: string[]; known?: number;    // its other names in the title's script, and how many Wikipedias describe it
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

/** Who and what a work is, to compare with the guide's description. */
export interface Facts { people: string[]; genres: string[] }

interface CardRequest {
  get: Fetch; candidate: Candidate & { sure?: boolean }; lang: string;
  guideTitle?: string;                 // the title as the guide has it
}
/** `whole`: every service answered, so the card may be kept. */
interface Card { card: Details; whole: boolean }

export interface Source {
  id: string;
  ids?: RegExp;                        // the works whose facts and card come from here
  timeout?: number;                    // the others do not wait for it longer than this
  /** `kind`: only this kind of work, when the guide names it. */
  search: (get: Fetch, query: string, lang: string, kind?: Kind) => Promise<Candidate[]>;
  facts?: (get: Fetch, c: Candidate, lang: string) => Promise<Facts>;
  card?: (r: CardRequest) => Promise<Card>;
}

export const NO_FACTS: Facts = { people: [], genres: [] };
/** An empty card for a candidate; the service fills in what it knows. */
export const blank = (c: Candidate, source: string[]): Details => ({ imdb: c.imdb, kind: c.kind, name: c.name, year: c.year ? String(c.year) : undefined, genres: [], cast: [], director: [], poster: c.poster, background: c.background, source });

export const yearOf = (s: unknown): number | undefined => { const m = /(\d{4})/.exec(String(s || '')); return m ? Number(m[1]) : undefined; };
export const list = (v?: string | string[]): string[] => (Array.isArray(v) ? v : v ? [v] : []);
