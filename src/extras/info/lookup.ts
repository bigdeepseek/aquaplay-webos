// Guide title to ranked candidates to localized details. Caches both steps so the
// same programme is looked up once.
import { GENRE_RE, genreFromText, classify, evidence, nameScore, normalize, parseTitle, peopleHits, type Evidence, type ParsedTitle } from './title.ts';
import { cinemetaMeta, cinemetaSearch, fromCinemeta, genresIn, showDetails, tmdbDetails, tmdbSearch, translate, wikidataSearch, wikidataShows, wikiLocalized, type Candidate, type Details, type Fetch } from './sources.ts';

export interface Ranked extends Candidate { score: number; sure: boolean }

export const SURE = 0.7;      // confident match
const KEEP = -0.2;            // still worth offering as an alternative (same name, weaker evidence)

/** Name match (all words), Cinemeta's own top hit (it knows alternate titles), year and type. */
export function rank(cands: Candidate[], p: ParsedTitle, ev?: Evidence, people?: Record<string, string[]>, genres?: Record<string, string[]>): Ranked[] {
  const seen: Record<string, Ranked> = {};
  for (const c of cands) {
    let score = Math.max(nameScore(c.name, p.query), ...p.fallbacks.map((f) => nameScore(c.name, f) - 0.05));
    if (c.src === 'cinemeta' && c.pos === 0) score = Math.max(score, 0.5);
    const year = p.year || (ev && c.year && ev.years.indexOf(c.year) >= 0 ? c.year : undefined);
    if (year && c.year) score += c.year === year ? 0.25 : Math.abs(c.year - year) <= 1 ? 0.1 : -0.3;
    // People named in the guide's description are the strongest cross-language evidence.
    const names = people && people[c.imdb];
    if (ev && names && names.length) { const hits = peopleHits(names, ev); score += hits >= 2 ? 0.7 : hits === 1 ? 0.3 : -0.4; }
    // The guide already names the kind (type prefix, season or episode): the other kind is very unlikely.
    if (p.kind) score += c.kind === p.kind ? 0.1 : -0.35;
    // The guide already names the genre (prefix or description): prefer it over a namesake of another kind.
    const g = genres && genres[c.imdb];
    if (p.genre && g && g.length) score += g.some((x) => GENRE_RE[p.genre!].test(x)) ? 0.3 : -0.25;
    // Same name in the same script ("Фарго" = "Фарго") beats a transliteration ("Fargo").
    const plain = (x: string) => x.toLowerCase().replace(/[^\p{L}\p{N}]+/gu, ' ').trim();
    if (plain(c.name) === plain(p.query) && (!p.kind || c.kind === p.kind)) score += 0.1;
    // A guide showing an episode of a series is most likely showing one that is still airing.
    if (p.kind === 'series' && p.episode && c.ongoing && c.year && c.year >= new Date().getFullYear() - 2) score += 0.15;
    const prev = seen[c.imdb];
    if (!prev || prev.score < score) seen[c.imdb] = { ...c, poster: c.poster || prev?.poster, score, sure: score >= SURE };
  }
  const byTitle: Record<string, Ranked> = {};
  for (const r of Object.keys(seen).map((k) => seen[k])) {
    const t = normalize(r.name) + '|' + (r.year || '');
    const o = byTitle[t];
    if (!o || r.score > o.score || (r.score === o.score && r.src === 'tmdb')) byTitle[t] = o && !r.poster ? { ...r, poster: o.poster } : r;
  }
  return Object.keys(byTitle).map((k) => byTitle[k]).filter((c) => c.score > KEEP).sort((a, b) => b.score - a.score);
}

// Small and bounded: 50 entries in memory, 150 on disk, each kept 7 days.
const MEMO_MAX = 50, DISK_MAX = 150, TTL = 7 * 864e5;
const MEMO = new Map<string, unknown>();
export const CACHE_KEY = 'webos.info.cache.v10';

/** A card that adds nothing beyond the guide (no picture, no real description) is noise, not a match. */
export function adds(d: Details, pictureLoads = !!d.poster): boolean {
  return pictureLoads || (!!d.plot && d.plot.replace(/\s+/g, ' ').trim().length >= 40);
}

/** Older cache formats are dropped, so a format change never leaves storage behind. */
export function dropStaleCaches(storage: Storage = localStorage): number {
  const stale: string[] = [];
  for (let i = 0; i < storage.length; i++) { const k = storage.key(i); if (k && k.indexOf('webos.info.cache.') === 0 && k !== CACHE_KEY) stale.push(k); }
  stale.forEach((k) => storage.removeItem(k));
  return stale.length;
}
function readDisk(): Record<string, { v: unknown; t: number }> {
  try { return JSON.parse(localStorage.getItem(CACHE_KEY) || '{}'); } catch { return {}; }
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
  try {
    const all = readDisk(), now = Date.now();
    all[k] = { v, t: now };
    const keys = Object.keys(all).filter((x) => now - all[x].t <= TTL).sort((a, b) => all[a].t - all[b].t);
    const keep: typeof all = {};
    for (const x of keys.slice(-DISK_MAX)) keep[x] = all[x];
    localStorage.setItem(CACHE_KEY, JSON.stringify(keep));
  } catch { /* quota: the memory cache still works */ }
}

export interface Found { parsed: ParsedTitle; list: Ranked[]; similar: Ranked[] }

export async function findCandidates(getRaw: Fetch, rawTitle: string, lang: string, desc?: string, fresh = false): Promise<Found> {
  // A failed request is not "no results": it must not be cached, or a retry would find nothing for a week.
  let failed = false;
  const get: Fetch = (url) => getRaw(url).catch((e) => { failed = true; throw e; });
  const parsed = parseTitle(rawTitle);
  parsed.kind = classify(parsed, rawTitle, desc);
  parsed.genre = parsed.genre || genreFromText(String(desc || ''));
  const ev = evidence(desc);
  const needMeta = ev.words.length > 0 || !!parsed.genre;
  const key = `c|${lang}|${parsed.query}|${parsed.kind || ''}|${parsed.year || ''}|${parsed.genre || ''}|${ev.years.join(',')}|${(desc || '').length}`;
  const hit = fresh ? undefined : cacheGet<Ranked[]>(key);   // fresh: the viewer asked to look again
  if (hit) return { parsed, list: hit, similar: [] };
  // Cast/director and genres of the leading candidates, to test against the description and the guide's hints.
  const people: Record<string, string[]> = {}, genres: Record<string, string[]> = {};
  const fetchMeta = async (cs: Candidate[]) => {
    if (!needMeta) return;
    await Promise.all(cs.filter((c) => !people[c.imdb] && c.imdb.indexOf('wd:') !== 0).slice(0, 6).map(async (c) => {
      if (c.src === 'tmdb') {
        const d = await tmdbDetails(get, c, lang).catch(() => null);
        people[c.imdb] = d ? d.cast.concat(d.director) : []; genres[c.imdb] = d ? d.genres : [];
        return;
      }
      const m = await cinemetaMeta(get, c.kind, c.imdb).catch(() => null);
      people[c.imdb] = m ? ([] as string[]).concat(m.cast || [], Array.isArray(m.director) ? m.director : m.director ? [m.director] : []) : [];
      genres[c.imdb] = m ? m.genres || m.genre || [] : [];
    }));
  };
  const pool: Candidate[] = [];
  let list: Ranked[] = [];
  if (parsed.kind === 'show') {
    // TV programmes: Wikipedia/Wikidata first, then IMDb/TMDB series. Films are ranked down, not removed,
    // so a same-named film can still show up under "Похожие названия".
    for (const q of [parsed.query].concat(parsed.fallbacks)) {
      if (!q || q.length < 2) continue;
      pool.push(...(await wikidataShows(get, q, lang).catch(() => [] as Candidate[])));
      list = rank(pool, { ...parsed, query: q }, ev).filter((c) => c.score >= 0.45);
      if (list.length && list[0].sure) break;
    }
    if (!list.length || !list[0].sure) {
      const found = await Promise.all([cinemetaSearch(get, parsed.query).catch(() => [] as Candidate[]), tmdbSearch(get, parsed.query, lang).catch(() => [] as Candidate[])]);
      pool.push(...found[0], ...found[1]);
      list = rank(pool, parsed, ev).filter((c) => c.sure || c.imdb.indexOf('wd:') === 0);
    }
  } else {
    for (const q of [parsed.query].concat(parsed.fallbacks)) {
      if (!q || q.length < 2) continue;
      const ctx = { ...parsed, query: q };
      // Cinemeta (IMDb) and TMDB (better for new and regional titles, already localized) together;
      // Wikidata only when neither is sure.
      const found = await Promise.all([cinemetaSearch(get, q, parsed.kind).catch(() => [] as Candidate[]), tmdbSearch(get, q, lang, parsed.kind).catch(() => [] as Candidate[])]);
      const cm = found[0].concat(found[1]);
      await fetchMeta(cm);
      pool.push(...cm);
      list = rank(pool, ctx, ev, people, genres);
      if (!list.length || !list[0].sure) {
        const wd = await wikidataSearch(get, q, lang).catch(() => [] as Candidate[]);
        await fetchMeta(wd);
        pool.push(...wd);
        list = rank(pool, ctx, ev, people, genres);
      }
      if (list.length && list[0].sure) break;
    }
  }
  const sure = list.length && list[0].sure ? list.slice(0, 8) : [];
  // Nothing confident: offer only near-identical names, any kind, for the viewer to judge (never a confident claim).
  const similar = sure.length ? [] : rank(pool, { ...parsed, kind: undefined }, ev, people, genres)
    .filter((c) => nameScore(c.name, parsed.query) >= 0.85).slice(0, 6).map((c) => ({ ...c, sure: false }));
  if (!sure.length && !similar.length && failed) throw new Error('lookup service unreachable');
  if (sure.length) cachePut(key, sure);        // only confident results are kept
  return { parsed, list: sure, similar };
}

/** Wikipedia names the work the way the audience knows it ("Джекпот"); Wikidata labels may differ or carry "(фильм)". */
export function localName(label: string | undefined, plot: string | undefined): string | undefined {
  const q = /^\s*[«"„]([^»"“]{1,80})[»"“]/.exec(plot || '');
  if (q) return q[1].replace(/[\u0300-\u036f\u0301]/g, '').trim();
  return label ? label.replace(/\s*\([^)]*\)\s*$/, '').trim() : undefined;
}

/**
 * Details for a candidate, always in the interface language `lang`:
 * Wikipedia/Wikidata first; otherwise the guide's own title, a genre dictionary and a
 * machine translation of the plot (marked as such). `onFast` gets the Cinemeta card first.
 */
export async function details(get: Fetch, c: Candidate & { sure?: boolean }, lang: string, onFast?: (d: Details) => void, guideTitle?: string, fresh = false): Promise<Details> {
  const key = `d|${lang}|${c.imdb}`;
  const hit = fresh ? undefined : cacheGet<Details>(key);
  if (hit) return hit;
  if (c.imdb.indexOf('tmdb:') === 0) {
    const d = await tmdbDetails(get, c, lang).catch(() => null);
    if (d) {
      // TMDB answers in the interface language; translate only if it had no plot in it.
      if (!d.plot && lang !== 'en') { const en = await tmdbDetails(get, c, 'en').catch(() => null); if (en && en.plot) { const t = await translate(get, en.plot, 'en', lang).catch(() => null); if (t) { d.plot = t; d.plotLang = lang; d.machine = true; d.source.push('MyMemory'); } } }
      cachePut(key, d);
      return d;
    }
    return { imdb: c.imdb, kind: c.kind, name: c.name, genres: [], cast: [], director: [], poster: c.poster, source: ['TMDB'] };
  }
  if (c.imdb.indexOf('wd:') === 0) {
    const d = await showDetails(get, c);
    const n = localName(d.name, d.plot);
    if (n) d.name = n;
    const partial = d.partial; delete d.partial;
    if (!partial) cachePut(key, d);          // a failed Wikipedia request must not leave a picture-less card for a week
    return d;
  }
  const en = lang === 'en';
  let partial = false;   // a source failed: show what we have, but do not keep it
  const locP = en ? Promise.resolve({} as Awaited<ReturnType<typeof wikiLocalized>>) : wikiLocalized(get, c.imdb, lang).catch(() => { partial = true; return {} as Awaited<ReturnType<typeof wikiLocalized>>; });
  const meta = await cinemetaMeta(get, c.kind, c.imdb).catch(() => { partial = true; return null; });
  const base: Details = meta ? fromCinemeta(meta, c.kind) : { imdb: c.imdb, kind: c.kind, name: c.name, year: c.year ? String(c.year) : undefined, genres: [], cast: [], director: [], poster: c.poster, source: [] };
  if (onFast && !en) onFast({ ...base, plot: undefined, genres: genresIn(base.genres, lang) || [], source: base.source.slice() });
  if (en) { cachePut(key, base); return base; }

  const loc = await locP;
  const name = localName(loc.name, loc.plotLang === lang ? loc.plot : undefined) || (c.sure && guideTitle ? guideTitle : undefined);
  if (name && name !== base.name) { base.originalName = base.name; base.name = name; }
  if (loc.genres && loc.genres.length) base.genres = loc.genres;
  else base.genres = genresIn(base.genres, lang) || base.genres;
  if (loc.cast && loc.cast.length) base.cast = loc.cast;
  if (loc.director && loc.director.length) base.director = loc.director;
  if (loc.plot && loc.plotLang === lang) { base.plot = loc.plot; base.plotLang = lang; }
  else if (base.plot) {
    const from = base.plotLang || 'en';
    const t = await translate(get, loc.plot && loc.plotLang === 'en' ? loc.plot : base.plot, from, lang).catch(() => { partial = true; return null; });
    if (t) { base.plot = t; base.plotLang = lang; base.machine = true; base.source.push('MyMemory'); }
  }
  if (loc.wikidata) base.source.push('Wikidata', 'Wikipedia');
  if (!partial) cachePut(key, base);
  return base;
}
