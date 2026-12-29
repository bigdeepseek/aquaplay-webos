// Guide titles and what must be read from them. Works are long in the public domain or made up.
import { parseTitle, type ParsedTitle } from './title.ts';

/** A title, what it must be read as, and the guide's description when that decides it. */
type Case = [title: string, reads: Partial<ParsedTitle>, desc?: string];
/** What is read from a case, only the fields it names. */
export function read([title, reads, desc]: Case): Partial<ParsedTitle> {
  const got = parseTitle(title, desc);
  return Object.fromEntries((Object.keys(reads) as (keyof ParsedTitle)[]).map((k) => [k, got[k]]));
}

// How seasons and episodes are written in each language is checked in src/languages.test.ts.
export const CASES: Case[] = [
  ['Treasure Island S05E14', { query: 'Treasure Island', kind: 'series', season: 5, episode: 14 }],
  ['Treasure Island. Season 2. 5th episode - The Map', { query: 'Treasure Island', season: 2, episode: 5 }],
  ['Treasure Island (11th episode)', { query: 'Treasure Island', kind: 'series', episode: 11 }],
  ['Treasure Island | 7', { query: 'Treasure Island', kind: 'series', episode: 7, season: undefined }],
  ['Series: Treasure Island 6 The Old Sailor', { query: 'Treasure Island', kind: 'series', season: 6 }],
  ['Series: Treasure Island (The Map)', { query: 'Treasure Island', kind: 'series' }],
  ['Metropolis (1927)', { query: 'Metropolis', year: 1927 }],
  ['Metropolis (12+)', { query: 'Metropolis' }],
  ['Metropolis (+12)', { query: 'Metropolis' }],
  ['Metropolis (-12)', { query: 'Metropolis' }],
  ['Treasure Island 5:e avsnitt', { query: 'Treasure Island', kind: 'series', episode: 5 }],
  ['Metropolis (PG-13)', { query: 'Metropolis' }],
  ['Metropolis (FSK 12)', { query: 'Metropolis' }],
  ['Metropolis (subtitles)', { query: 'Metropolis' }],
  ['Film: Metropolis', { query: 'Metropolis', kind: 'movie' }],
  ['★ «Metropolis»', { query: 'Metropolis' }],
  ['Frankenstein: The Modern Prometheus', { query: 'Frankenstein: The Modern Prometheus' }],
  ['► North – South. Final. 2026/27', { query: 'North – South. Final. 2026/27' }],
];
