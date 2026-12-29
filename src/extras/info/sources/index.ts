// Every lookup service, all keyless and public, and the order they are asked in.
import type { Candidate, Source } from './source.ts';
import { cinemeta } from './cinemeta.ts';
import { tmdb } from './tmdb.ts';
import { programmes, wikidata } from './wikidata.ts';

const SOURCES: Source[] = [cinemeta, tmdb, wikidata, programmes];

/** Asked in rounds: each round together, the next one only when none is sure yet. */
export const WORKS: Source[][] = [[cinemeta, tmdb], [wikidata]];
/** Asked for anything at all when nothing fits. It answers only what it knows; Cinemeta always answers something. */
export const ANYTHING: Source[] = [tmdb];
export const PROGRAMMES: Source[][] = [[programmes], [cinemeta, tmdb]];

/** The service a found work's facts and card come from. */
export const ownerOf = (c: Candidate): Source | undefined => SOURCES.filter((s) => s.ids && s.ids.test(c.imdb))[0];
