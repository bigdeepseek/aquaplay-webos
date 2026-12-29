// Guide title to ranked candidates to localized details. Caches both steps so the
// same programme is looked up once.
import { forget, KEPT, safe } from '../../aquaplay.ts';
import { attempts, yearAfter, GENRE_RE, genreFromText, classify, evidence, misspelt, nameLangs, nameScore, normalize, parseTitle, peopleHits, shorter, slip, titleLang, type Evidence, type ParsedTitle } from './title.ts';
import { ANYTHING, ownerOf, PROGRAMMES, WORKS } from './sources/index.ts';
import { blank, NO_FACTS, type Candidate, type Details, type Facts, type Fetch, type Source } from './sources/source.ts';
import { openings, wikidataNames } from './sources/wikidata.ts';
import type { Try } from './parts.ts';

export interface Ranked extends Candidate { score: number; sure: boolean }

const SURE = 0.7;      // confident match
const SHORTER = 4;     // rounds of taking words off a title nobody knows, at most
const KEEP = -0.2;            // still worth offering as an alternative (same name, weaker evidence)

// Written without spaces, a longer name merely containing the title looks alike ("news" and "news woman").
const SPACELESS = /[\u3040-\u30ff\u3400-\u9fff]/;

/** One work under the ids of two services: the same year and name, or any shared name when the kind agrees too. */
function sameWork(a: Candidate, b: Candidate): boolean {
  if ((a.year || '') !== (b.year || '')) return false;
  if (normalize(a.name) === normalize(b.name)) return true;
  const one = names(a).map(normalize);
  return !!a.year && a.kind === b.kind && /^tt/.test(a.imdb) !== /^tt/.test(b.imdb) && names(b).some((n) => one.indexOf(normalize(n)) >= 0);
}

/** Name match (all words), Cinemeta's own top hit (it knows alternate titles), year and type. */
export function rank(cands: Candidate[], p: ParsedTitle, ev?: Evidence, facts: Record<string, Facts> = {}): Ranked[] {
  const seen: Record<string, Ranked> = {};
  // One word in front of a title whose kind is unknown ("Rowing: A - B") names a subject, not a work: never enough alone.
  const subject = (q: string) => !p.kind && p.fallbacks.indexOf(q) >= 0 && !/\s/.test(q) && !SPACELESS.test(q);
  for (const c of cands) {
    const all = names(c), best = (q: string) => Math.max(...all.map((n) => { const s = nameScore(n, q); return s < 0.9 && SPACELESS.test(q) ? s / 2 : s; }));
    const trust = (q: string) => (subject(q) ? Math.min(best(q), 0.5) : best(q));
    let score = Math.max(trust(p.query), ...p.fallbacks.map((f) => trust(f) - 0.05));
    if (score < SURE && !subject(p.query) && all.some((n) => misspelt(n, p.query))) score = SURE + 0.02;
    if (c.known && score >= SURE) score += Math.min(0.12, Math.log10(c.known + 1) * 0.06);   // of two works with one name, the better known
    if (c.src === 'cinemeta' && c.pos === 0) score = Math.max(score, 0.5);
    const year = p.year || (ev && c.year && ev.years.indexOf(c.year) >= 0 ? c.year : undefined);
    if (year && c.year) score += c.year === year ? 0.25 : Math.abs(c.year - year) <= 1 ? 0.1 : -0.3;
    // People named in the guide's description are the strongest cross-language evidence.
    const { people: cast, genres: g } = facts[c.imdb] || NO_FACTS;
    if (ev && cast.length) { const hits = peopleHits(cast, ev); score += hits >= 2 ? 0.7 : hits === 1 ? 0.3 : -0.4; }
    // The guide already names the kind (season, episode or a type in front): the other kind is very unlikely.
    if (p.kind) score += c.kind === p.kind ? 0.1 : -0.35;
    // The guide already names the genre (prefix or description): prefer it over a namesake of another kind.
    if (p.genre && g.length) score += g.some((x) => GENRE_RE[p.genre!]?.test(x)) ? 0.3 : -0.25;
    // The same name in the same script beats a transliteration.
    const plain = (x: string) => x.toLowerCase().replace(/[^\p{L}\p{N}]+/gu, ' ').trim();
    if (plain(c.name) === plain(p.query) && (!p.kind || c.kind === p.kind)) score += 0.1;
    // A guide showing an episode of a series is most likely showing one that is still airing.
    if (p.kind === 'series' && p.episode && c.ongoing && c.year && c.year >= new Date().getFullYear() - 2) score += 0.15;
    const prev = seen[c.imdb];
    if (!prev || prev.score < score) seen[c.imdb] = { ...c, poster: c.poster || prev?.poster, score, sure: score >= SURE };
  }
  const out: Ranked[] = [];
  for (const r of Object.keys(seen).map((k) => seen[k]).filter((c) => c.score > KEEP).sort((a, b) => b.score - a.score)) {
    const i = out.findIndex((o) => sameWork(o, r)), o = out[i];
    if (!o) out.push(r);
    else out[i] = { ...(o.score === r.score && r.src === 'tmdb' && normalize(o.name) === normalize(r.name) ? r : o), poster: o.poster || r.poster };
  }
  return out;
}

// Small and bounded: 50 entries in memory, 150 on disk, each kept 7 days.
const MEMO_MAX = 50, DISK_MAX = 150, TTL = 7 * 864e5;
const MEMO = new Map<string, unknown>();
export const CACHE_KEY = KEPT.cache + 'v13';

/** A card that adds nothing beyond the guide (no picture, no real description) is noise, not a match. */
export function adds(d: Details, pictureLoads = !!d.poster): boolean {
  return pictureLoads || (!!d.plot && d.plot.replace(/\s+/g, ' ').trim().length >= 40);
}

/** Older cache formats are dropped, so a format change never leaves storage behind. */
export const dropStaleCaches = (storage: Storage = localStorage): number => forget(storage, KEPT.cache, CACHE_KEY);
function readDisk(): Record<string, { v: unknown; t: number }> {
  return safe(() => JSON.parse(localStorage.getItem(CACHE_KEY) || '{}')) || {};
}
function remember(k: string, v: unknown): void {
  MEMO.delete(k); MEMO.set(k, v);
  if (MEMO.size > MEMO_MAX) MEMO.delete(MEMO.keys().next().value as string);
}
function cacheGet<T>(k: string): T | undefined {
  if (MEMO.has(k)) return MEMO.get(k) as T;
  const e = readDisk()[k];
  if (!e || Date.now() - e.t > TTL) return undefined;
  remember(k, e.v);
  return e.v as T;
}
function cachePut(k: string, v: unknown): void {
  remember(k, v);
  safe(() => {                               // over quota: the memory cache still works
    const all = readDisk(), now = Date.now();
    all[k] = { v, t: now };
    const keys = Object.keys(all).filter((x) => now - all[x].t <= TTL).sort((a, b) => all[a].t - all[b].t);
    const keep: typeof all = {};
    for (const x of keys.slice(-DISK_MAX)) keep[x] = all[x];
    localStorage.setItem(CACHE_KEY, JSON.stringify(keep));
  });
}

const names = (c: Candidate): string[] => [c.name].concat(c.names || []);
const isSure = (list: Ranked[]): boolean => list.length > 0 && list[0].sure;
const wait = <T>(ms: number, value: T) => new Promise<T>((done) => setTimeout(() => done(value), ms));

/** One service's answer; none when it fails or takes longer than its own limit. */
const ask = (s: Source, ...query: Parameters<Source['search']>): Promise<Candidate[]> => {
  const answer = s.search(...query).catch(() => [] as Candidate[]);
  return s.timeout ? Promise.race([answer, wait(s.timeout, [] as Candidate[])]) : answer;
};

interface Found { parsed: ParsedTitle; list: Ranked[]; similar: Ranked[] }

/** `trying` hears every try as it happens. */
export async function findCandidates(getRaw: Fetch, rawTitle: string, lang: string, desc?: string, fresh = false, trying: (t: Try) => void = () => {}): Promise<Found> {
  // A failed request is not "no results": it must not be cached, or a retry would find nothing for a week.
  let failed = false;
  const get: Fetch = (url) => getRaw(url).catch((e) => { failed = true; throw e; });
  const parsed = parseTitle(rawTitle, desc);
  parsed.kind = classify(parsed, rawTitle, desc);
  parsed.genre = parsed.genre || genreFromText(String(desc || ''));
  const ev = evidence(desc);
  const needFacts = ev.words.length > 0 || !!parsed.genre;
  const key = `c|${lang}|${parsed.query}|${parsed.kind || ''}|${parsed.year || ''}|${parsed.genre || ''}|${ev.years.join(',')}|${(desc || '').length}`;
  const hit = fresh ? undefined : cacheGet<Ranked[]>(key);   // fresh: the viewer asked to look again
  if (hit) return { parsed, list: hit, similar: [] };
  // The title may be in another language than the interface: search and compare in the title's own.
  const inLang = titleLang(parsed.query, lang);
  const pool: Candidate[] = [];
  const facts: Record<string, Facts> = {};
  /** Cast, director and genres of the leading candidates, to test against the description and the guide's hints. */
  const fetchFacts = (cs: Candidate[]) => Promise.all(cs.filter((c) => needFacts && !facts[c.imdb] && ownerOf(c)?.facts).slice(0, 6)
    .map(async (c) => { facts[c.imdb] = await ownerOf(c)!.facts!(get, c, lang).catch(() => NO_FACTS); }));
  /** Other names of what the services found, so a local, unofficial or misspelt title is recognised. */
  const fetchNames = async (cs: Candidate[]) => {
    const ids = cs.filter((c) => !c.names && /^tt/.test(c.imdb)).map((c) => c.imdb).filter((x, i, a) => a.indexOf(x) === i).slice(0, 16);
    const known = await wikidataNames(get, ids, nameLangs(parsed.query)).catch(() => ({} as Awaited<ReturnType<typeof wikidataNames>>));
    for (const c of cs) { const k = known[c.imdb]; if (k) { c.names = k.names; c.known = k.known; } }
  };
  /** One round of services for one query; what they find joins the pool. */
  const search = async (round: Source[], q: string, more: boolean, kind?: ParsedTitle['kind']): Promise<Candidate[]> => {
    trying({ title: parsed.query, part: q, loose: round === ANYTHING });
    const found = (await Promise.all(round.map((s) => ask(s, get, q, inLang, kind)))).flat();
    if (more) await Promise.all([fetchFacts(found), fetchNames(found)]);
    pool.push(...found);
    return found;
  };
  const queries = [parsed.query].concat(parsed.fallbacks).filter((q) => q && q.length > 1);
  let list: Ranked[] = [], lone: Candidate[] = [];
  if (parsed.kind === 'show') {
    // TV programmes: Wikipedia/Wikidata first, then IMDb/TMDB series. Films are ranked down, not removed,
    // so a same-named film can still be offered as similar.
    const [own, others] = PROGRAMMES;
    for (const q of queries) {
      await search(own, q, false);
      list = rank(pool, { ...parsed, query: q }, ev).filter((c) => c.score >= 0.45);
      if (isSure(list)) break;
    }
    if (!isSure(list)) {
      await search(others, parsed.query, false);
      list = rank(pool, parsed, ev).filter((c) => c.sure || c.imdb.indexOf('wd:') === 0);
    }
  } else {
    for (const q of queries) for (const round of WORKS) {
      if (isSure(list)) break;
      const found = await search(round, q, true, parsed.kind);
      if (q === parsed.query && round === WORKS[0]) lone = found.filter((c) => c.src === 'cinemeta');
      list = rank(pool, { ...parsed, query: q }, ev, facts);
    }
  }
  // Some guides mark a series as a film, and its second season "Title 2". Believed only when the description agrees.
  const numbered = /^(.*\D)\s+\d{1,2}$/.exec(parsed.query);
  if (!isSure(list) && (parsed.kind === 'movie' || (!parsed.kind && numbered)) && (ev.years.length || ev.words.length)) {
    const series: ParsedTitle = { ...parsed, kind: 'series', query: numbered ? numbered[1] : parsed.query, fallbacks: [] };
    const found = (await search(WORKS[0], series.query, true, 'series')).filter((c) => c.kind === 'series');
    const agrees = (c: Candidate) => (!!c.year && ev.years.indexOf(c.year) >= 0) || peopleHits((facts[c.imdb] || NO_FACTS).people, ev) > 0;
    const right = rank(found, series, ev, facts).filter((c) => c.sure && agrees(c));
    if (right.length) list = right;
  }
  // Not a single answer from any service: a badly misspelt title. Its first word is corrected from the
  // names of works that have it, and the result is only ever offered, never claimed.
  let guess: Ranked[] = [];
  const [first, second] = parsed.query.split(' ');
  if (!pool.length && parsed.kind !== 'show' && second && first.length >= 6 && !yearAfter(parsed.query, first)) {
    const near = await search([WORKS[0][0]], first, true, parsed.kind);
    const right = near.flatMap(names).flatMap((n) => n.split(/[^\p{L}\p{N}]+/u)).filter((w) => slip(normalize(w), normalize(first)))[0];
    for (const q of right ? [`${right} ${second}`, right] : []) {
      guess = rank(q === right ? near : await search([WORKS[0][0]], q, true, parsed.kind), { ...parsed, query: q, fallbacks: [] }, ev).filter((c) => c.sure).slice(0, 3);
      if (guess.length) break;
    }
    pool.length = 0;
  }
  let sure = isSure(list) ? list.slice(0, 8) : [];
  // Nothing confident: offer only near-identical names, any kind, for the viewer to judge (never a confident claim).
  let similar = sure.length ? [] : rank(pool, { ...parsed, kind: undefined }, ev, facts)
    .filter((c) => names(c).some((n) => nameScore(n, parsed.query) >= 0.85)).concat(guess).slice(0, 6).map((c) => ({ ...c, sure: false }));
  // Cinemeta's only answer to the whole title, under a name nothing ties to it: it can be the original of a local one.
  // Claimed when Wikipedia opens an article with this title and the year of the work, else offered.
  if (lone.length !== 1 || !/\s/.test(parsed.query) || (parsed.year && Math.abs((lone[0].year || 0) - parsed.year) > 1)) lone = [];
  if (!sure.length && !similar.length && lone.length) {
    const told = (text: string) => ` ${normalize(text)} `.indexOf(` ${normalize(parsed.query)} `) >= 0 && evidence(text).years.indexOf(lone[0].year!) >= 0;
    if ((await openings(get, parsed.query, inLang).catch(() => [])).some(told)) sure = [{ ...lone[0], score: SURE, sure: true }];
  }
  // Still nothing: the title may start or end with the guide's own words. What has the rest as its name is offered,
  // by any of its names: a service can know the local one and still answer with the original.
  // It is claimed only when a year stood behind the name and is the work's own: "Name 1999". One word needs that year.
  if (!sure.length && !similar.length && parsed.kind !== 'show') for (const round of attempts(parsed.query, SHORTER)) {
    similar = (await Promise.all(round.map(async (q) => {
      const year = yearAfter(parsed.query, q), whole = parsed.query.indexOf(q) === 0;
      return rank(await search(WORKS[0], q, true), { ...parsed, query: q, fallbacks: [], year: year || parsed.year, kind: parsed.kind && year ? parsed.kind : undefined }, ev, facts)
        .filter((c) => names(c).some((n) => nameScore(n, q) >= 0.95) && (/\s/.test(q) || !year || Math.abs((c.year || 0) - year) <= 1))
        .map((c) => ({ ...c, sure: c.sure && whole && !!year && c.year === year }));
    }))).flat().filter((c, n, all) => all.findIndex((x) => x.imdb === c.imdb) === n).slice(0, 6);
    if (isSure(similar)) { sure = similar; similar = []; break; }
    if (similar.length) break;
  }
  // Something rather than nothing: a word less each time until the service knows anything. Unchecked, so only offered:
  // the same name first, then Cinemeta's only answer, then the rest.
  if (!sure.length && !similar.length && parsed.kind !== 'show') for (const q of [parsed.query].concat(shorter(parsed.query, 1))) {
    if (q.length < 3 && !SPACELESS.test(q)) break;
    similar = (await search(ANYTHING, q, false)).map((c) => ({ ...c, score: nameScore(c.name, parsed.query), sure: false })).sort((a, b) => b.score - a.score || a.pos! - b.pos!);
    const same = similar.filter((c) => c.score >= 0.95);
    similar = same.concat(lone.map((c) => ({ ...c, score: 0, sure: false })), similar.filter((c) => same.indexOf(c) < 0)).slice(0, 6);
    if (similar.length) break;
  }
  if (!sure.length && !similar.length && failed) throw new Error('lookup service unreachable');
  if (sure.length) cachePut(key, sure);        // only confident results are kept
  return { parsed, list: sure, similar };
}

/** The card for a candidate, always in the interface language. */
export async function details(get: Fetch, candidate: Candidate & { sure?: boolean }, lang: string, guideTitle?: string, fresh = false): Promise<Details> {
  const key = `d|${lang}|${candidate.imdb}`;
  const hit = fresh ? undefined : cacheGet<Details>(key);
  if (hit) return hit;
  const owner = ownerOf(candidate);
  if (!owner?.card) return blank(candidate, []);
  const { card, whole } = await owner.card({ get, candidate, lang, guideTitle });
  if (whole) cachePut(key, card);          // one with a failed request in it must not stay for a week
  return card;
}
