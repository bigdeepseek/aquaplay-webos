// Works are long in the public domain or made up, and so are the people in them.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { classify, evidence, genreFromText, misspelt, nameScore, parseTitle, peopleHits, similarity, skeleton, titleLang } from './title.ts';
import { shortened } from './texts.ts';
import { cleanTitle, PLACEHOLDER, sameProgramme } from './programme.ts';
import { adds, CACHE_KEY, details, dropStaleCaches, findCandidates, rank } from './lookup.ts';
import { localName, showDetails } from './sources/wikidata.ts';

// How seasons and episodes are written in each language is checked in src/languages.test.ts.
const cases: [string, Partial<ReturnType<typeof parseTitle>>][] = [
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
for (const [raw, want] of cases) {
  test(`parseTitle: ${raw}`, () => {
    const got = parseTitle(raw);
    for (const k of Object.keys(want) as (keyof typeof want)[]) assert.deepEqual(got[k], want[k], `${k} of "${raw}"`);
  });
}

test('shorter fallbacks cover episode titles and subtitles', () => {
  assert.deepEqual(parseTitle('Treasure Island. The Map').fallbacks, ['Treasure Island']);
  assert.deepEqual(parseTitle('Frankenstein: The Modern Prometheus').fallbacks, ['Frankenstein']);
});

test('names are compared across alphabets', () => {
  assert.equal(similarity('Metropolis', 'Metropolis'), 1);
  for (const [a, b] of [['Οδύσσεια', 'Odysseia'], ['Дракула', 'Drakula']]) assert.ok(similarity(a, b) > 0.8, a);
  assert.ok(similarity('Οδύσσεια', 'Metropolis') < 0.2);
  for (const [a, b] of [['Όμηρος', 'Omiros'], ['Tolstoy', 'Tolstoi'], ['Шекспир', 'Shekspir'], ['Τζον', 'John'], ['Μπετόβεν', 'Beethoven']]) assert.equal(skeleton(a), skeleton(b), a);
  assert.notEqual(skeleton('Shelley'), skeleton('Stoker'));
});

test('a longer title that only starts like the guide title is another work', () => {
  assert.ok(nameScore('Dracula Returns Again', 'Dracula') < 0.7);
  assert.ok(nameScore('The Tempest Returns', 'The Tempest') < 0.7);
  assert.ok(nameScore('Odysseia', 'Οδύσσεια') > 0.8);
});

test('rank: a film cannot win when the guide says series', () => {
  const p = parseTitle('Dracula. Season 1. Episode 1');
  assert.ok(rank([{ imdb: 'tt1', name: 'Dracula', kind: 'movie', year: 1931, src: 'wikidata', pos: 0 }], p).every((c) => !c.sure));
  assert.equal(rank([{ imdb: 'tt2', name: 'Dracula', kind: 'series', src: 'cinemeta', pos: 0 }], p)[0].imdb, 'tt2');
});

test('people and years in the description pick the right one of two namesakes', () => {
  const ev = evidence('A crew looks for gold. Director: Ada Marlow. Cast: Ben Harker, Cora Whitfield. 1925.');
  assert.deepEqual(ev.years, [1925]);
  const people = ['Ben Harker', 'Cora Whitfield', 'Ada Marlow'];
  assert.equal(peopleHits(people, ev), 3);
  const r = rank([
    { imdb: 'tt1', name: 'A Treasure Lost', year: 1924, kind: 'movie', src: 'cinemeta', pos: 0 },
    { imdb: 'tt2', name: 'The Gold Island', year: 1925, kind: 'movie', src: 'cinemeta', pos: 1 },
  ], parseTitle('Film: Treasure'), ev, { tt1: { people: ['Dan Foster', 'Eve Langley'], genres: [] }, tt2: { people, genres: [] } });
  assert.equal(r[0].imdb, 'tt2');
  assert.equal(r[0].sure, true);
  assert.ok(r.every((c, i) => i === 0 || !c.sure), 'the others are only alternatives');
});

test('localName prefers the title Wikipedia uses, without disambiguation', () => {
  assert.equal(localName('The Voyage (film)', 'A Trip to the Moon is a silent film'), 'The Voyage');
  assert.equal(localName('Le Voyage (film)', '«Le Voyage dans la Lune» est un film muet'), 'Le Voyage dans la Lune');
  for (const s of ['“Faust” is a silent film', '『Faust』は映画', '《Faust》是一部电影', '«Fa\u0302ust»', '«Fa\u05b7ust»', '«Fa\u064eust»']) assert.equal(localName(undefined, s), 'Faust', s);
  assert.equal(localName('Faust (Film)', undefined), 'Faust');
});

test('empty and odd inputs never throw', () => {
  for (const raw of ['', '   ', '—', '(PG)', 'Film:', '«»', '2025']) {
    const p = parseTitle(raw);
    assert.equal(typeof p.query, 'string');
    assert.deepEqual(rank([], p), []);
  }
  assert.deepEqual(evidence(undefined), { years: [], words: [] });
  assert.equal(peopleHits([], evidence('')), 0);
  assert.equal(nameScore('', ''), 0);
});

test('guide placeholders are not looked up', () => {
  for (const t of ['No information', 'no programme', 'N/A', '—', '', '...']) assert.ok(PLACEHOLDER.test(t), t);
  for (const t of ['Metropolis', 'News', 'A.B.C.', 'No Data for the Captain']) assert.ok(!PLACEHOLDER.test(t), t);
});

const ONLY_ENGLISH = { id: 'tt9', name: 'Treasure Island', type: 'series', genres: ['Adventure', 'Drama'], description: 'A guest arrives.', cast: ['Ben Harker'] };
/** Services that know the work in English only, and a translator that writes the language in front. */
const englishOnly = (calls: string[] = []) => async (url: string): Promise<unknown> => {
  calls.push(url);
  if (url.includes('cinemeta')) return { meta: ONLY_ENGLISH };
  if (url.includes('wikidata')) return { results: { bindings: [] } };
  if (url.includes('mymemory')) return { responseStatus: 200, responseData: { translatedText: `[${url.split('|').pop()}] A guest arrives.` } };
  throw new Error('unexpected ' + url);
};

test('the card is in the interface language even when the services only have English', async () => {
  const calls: string[] = [];
  const d = await details(englishOnly(calls), { imdb: 'tt9', name: 'Treasure Island', kind: 'series', sure: true }, 'es', 'La isla del tesoro');
  assert.deepEqual([d.name, d.originalName, d.genres, d.plot, d.machine], ['La isla del tesoro', 'Treasure Island', ['Aventura', 'Drama'], '[es] A guest arrives.', true]);
  assert.ok(calls.some((u) => u.includes('langpair=en|es')));
});

test('another interface language gives another card (the cache is per language)', async () => {
  for (const [lang, genre] of [['fr', 'Aventure'], ['ja', 'アドベンチャー'], ['tr', 'Macera']]) {
    const d = await details(englishOnly(), { imdb: 'tt9', name: 'Treasure Island', kind: 'series' }, lang);
    assert.deepEqual([d.plot, d.genres[0]], [`[${lang}] A guest arrives.`, genre]);
  }
});

test('classify: films, series and TV programmes from what the guide says', () => {
  const k = (t: string, d?: string) => classify(parseTitle(t), t, d);
  assert.equal(k('Film: Metropolis'), 'movie');
  assert.equal(k('Treasure Island. Season 10. Episode 3'), 'series');
  assert.equal(k('Morning News (repeat)'), 'show');
  assert.equal(k('One Hundred Questions', 'Game show. Players answer.'), 'show');
  assert.equal(k('Metropolis'), undefined);
  assert.equal(k('Film: One Hundred Questions', 'Game show.'), 'movie', 'the type in front still wins');
});

test('a TV programme is looked up in Wikipedia, not matched to a film', async () => {
  const get = async (url: string): Promise<unknown> => {
    if (url.includes('query.wikidata.org')) return { results: { bindings: [{ item: { value: 'http://www.wikidata.org/entity/Q1' }, label: { value: 'One Hundred Questions' }, desc: { value: 'game show' }, article: { value: 'https://en.wikipedia.org/wiki/X' }, types: { value: 'Q1186616' } }] } };
    if (url.includes('cinemeta')) return { metas: [{ id: 'tt1', name: 'One Hundred Questions', type: 'movie', releaseInfo: '1930' }] };
    if (url.includes('wikipedia.org/api')) return { extract: 'One Hundred Questions is a game show.', thumbnail: { source: 'https://pictures.example/x.jpg' } };
    throw new Error(url);
  };
  const { list } = await findCandidates(get, 'One Hundred Questions', 'en', 'Game show.');
  assert.equal(list[0].imdb, 'wd:Q1');
  assert.ok(list.every((c) => c.imdb.indexOf('wd:') === 0 || c.sure));
  const d = await details(get, list[0], 'en');
  assert.deepEqual([d.kind, d.poster, d.plot], ['show', 'https://pictures.example/x.jpg', 'One Hundred Questions is a game show.']);
});

test('symbols in front of a title are not shown', () => {
  assert.equal(cleanTitle('► Metropolis'), 'Metropolis');
  assert.equal(cleanTitle('★ «Metropolis»'), '«Metropolis»');
  assert.equal(cleanTitle('Metropolis'), 'Metropolis');
});

test('no confident match means no card, and nothing weak is offered', async () => {
  const get = async (url: string): Promise<unknown> => {
    if (url.includes('cinemeta') && url.includes('/catalog/')) return { metas: [{ id: 'tt7', name: 'The Last Harvest', type: 'movie', releaseInfo: '1914' }] };
    if (url.includes('cinemeta')) return { meta: { id: 'tt7', name: 'x', cast: [] } };
    return { metas: [], results: { bindings: [] } };
  };
  const { list, similar } = await findCandidates(get, 'The Garden at Noon', 'en', 'Talk show.');
  assert.deepEqual([list, similar], [[], []]);
});

test('a failed lookup is not cached: a retry really retries', async () => {
  let down = true, calls = 0;
  const get = async (url: string): Promise<unknown> => {
    calls++;
    if (down) throw new Error('HTTP 429');
    if (url.includes('cinemeta') && url.includes('/catalog/')) return { metas: [{ id: 'tt42', name: 'Retry Film', type: 'movie', releaseInfo: '2020' }] };
    if (url.includes('cinemeta')) return { meta: { id: 'tt42', name: 'Retry Film', cast: [] } };
    return { results: { bindings: [] } };
  };
  await assert.rejects(findCandidates(get, 'Film: Retry Film', 'en'));
  down = false;
  const before = calls;
  const { list } = await findCandidates(get, 'Film: Retry Film', 'en');
  assert.ok(calls > before, 'it asked again');
  assert.equal(list[0].imdb, 'tt42');
});

test("TV programme picture: Wikipedia's lead picture beats Wikidata's generic photo", async () => {
  const show = { imdb: 'wd:Q1', name: 'Evening News', kind: 'show' as const, article: 'https://en.wikipedia.org/wiki/X', photo: 'https://pictures.example/studio.jpg' };
  const d = await showDetails(async () => ({ extract: 'A news programme.', thumbnail: { source: 'https://pictures.example/logo.png' } }), show);
  assert.equal(d.poster, 'https://pictures.example/logo.png');
  const offline = await showDetails(async () => { throw new Error('HTTP 429'); }, show);
  assert.equal(offline.partial, true, 'a failed request is marked, so it is not cached');
});

test('rank: a series still airing beats an older namesake', () => {
  const r = rank([
    { imdb: 'tt1', name: 'Dracula', year: 1968, kind: 'series', src: 'cinemeta', pos: 0 },
    { imdb: 'tmdb:2', name: 'Dracula', year: new Date().getFullYear(), kind: 'series', src: 'tmdb', pos: 1, ongoing: true },
  ], parseTitle('Dracula | 7'));
  assert.equal(r[0].imdb, 'tmdb:2');
});

test('old cache formats are removed; the current one and other data stay', () => {
  const m = new Map<string, string>([['webos.info.cache.v1', 'x'], ['webos.info.cache.v6', 'x'], [CACHE_KEY, 'keep'], ['other.app.state', 'keep']]);
  const s = { get length() { return m.size; }, key: (i: number) => [...m.keys()][i] ?? null, getItem: (k: string) => m.get(k) ?? null, setItem: (k: string, v: string) => void m.set(k, v), removeItem: (k: string) => void m.delete(k), clear: () => m.clear() } as Storage;
  assert.equal(dropStaleCaches(s), 2);
  assert.deepEqual([...m.keys()].sort(), ['other.app.state', CACHE_KEY].sort());
});

test('quality gate: a match with no picture and no real description adds nothing', () => {
  const base = { imdb: 'tt1', kind: 'series' as const, name: 'Faust', genres: [], cast: [], director: [], source: [] };
  assert.equal(adds({ ...base, year: '1926' }), false);
  assert.equal(adds({ ...base, plot: 'Short.' }), false);
  assert.equal(adds({ ...base, plot: 'A scholar makes a bargain and learns what it costs him.' }), true);
  assert.equal(adds({ ...base, poster: 'https://x/p.jpg' }), true);
  assert.equal(adds({ ...base, poster: 'https://x/missing.jpg' }, false), false, 'an image address alone is not a picture');
});

test('of two namesakes, the genre in the description decides', () => {
  assert.equal(genreFromText('Animation for everyone. Drama.'), 'animation');
  assert.equal(genreFromText('Documentary about machines. Drama.'), 'documentary');
  assert.equal(genreFromText('Drama. Documentary.'), undefined, 'the first sentence only');
  for (const [genre, wins] of [['animation', 'tt2'], ['documentary', 'tt3']] as const) {
    const r = rank(['tt1', 'tt2', 'tt3'].map((imdb, pos) => ({ imdb, name: 'Pinocchio', year: 1911 + pos, kind: 'movie' as const, src: 'tmdb', pos })), { ...parseTitle('Film: Pinocchio'), genre }, undefined,
      { tt1: { people: [], genres: ['Drama'] }, tt2: { people: [], genres: ['Animation'] }, tt3: { people: [], genres: ['Documentary'] } });
    assert.equal(r[0].imdb, wins);
  }
});

test('shortened text loses its trailing dots, whole text is left alone', () => {
  for (const s of ['He finds a letter…', 'He finds a letter ... ']) assert.equal(shortened(s), 'He finds a letter');
  for (const s of ['He finds a letter. ...', 'He finds a letter.…']) assert.equal(shortened(s), 'He finds a letter.');
  for (const s of ['He reads… And she waits.', 'A whole sentence.', '…']) assert.equal(shortened(s), null);
});

test('a title is searched in its own language, not the interface language', () => {
  const cases: [string, string, string][] = [['Journey to the West', 'ja', 'en'], ['El viaje al oeste', 'es', 'es'], ['ألف ليلة وليلة', 'en', 'ar'], ['هزار و یک شب', 'fa', 'fa'], ['پینوکیو', 'en', 'fa'], ['Οδύσσεια', 'en', 'el'], ['אודיסאה', 'en', 'he'],
    ['रामायण', 'en', 'hi'], ['源氏物語', 'ja', 'ja'], ['かぐや姫', 'en', 'ja'], ['춘향전', 'en', 'ko'], ['西游记', 'en', 'zh'], ['Одіссея', 'en', 'uk'], ['Одиссея', 'en', 'ru']];
  for (const [title, ui, want] of cases) assert.equal(titleLang(title, ui), want, title + ' in ' + ui);
});

test('typing slips are recognised, other works are not', () => {
  for (const [name, typed] of [['Treasure Island', 'Tresure Island'], ['Around the World', 'Aruond the World'], ['Metropolis 2: The Return', 'Metropolus 2'], ['Los miserables', 'Los miserabels'], ['Οδύσσεια', 'Οδύσεια']]) assert.ok(misspelt(name, typed), typed);
  for (const [name, typed] of [['Metropolis 3', 'Metropolis 2'], ['The Metropolis', 'Metropolis 2'], ['Henry IV', 'Henry VI'], ['Closed Market', 'Market Close'], ['Faust', 'Fast'], ['House of Silence', 'House of Mirrors']]) assert.ok(!misspelt(name, typed), typed + ' is not ' + name);
});

// A tiny Cinemeta and Wikidata: search answers by text, Wikidata by the names it is asked for.
const fakeServices = (search: Record<string, { id: string; name: string; year: string }[]>, names: Record<string, [string, number]>) => async (url: string): Promise<unknown> => {
  const u = decodeURIComponent(url);
  if (u.includes('/catalog/movie/top/')) return { metas: (search[/search=(.*)\.json/.exec(u)![1]] || []).map((m) => ({ id: m.id, name: m.name, releaseInfo: m.year, type: 'movie' })) };
  if (u.includes('/catalog/')) return { metas: [] };
  if (u.includes('skos:altLabel')) return { results: { bindings: Object.keys(names).filter((id) => u.includes(id)).map((id) => ({ imdb: { value: id }, names: { value: names[id][0] }, known: { value: String(names[id][1]) } })) } };
  if (u.includes('sparql')) return { results: { bindings: [] } };
  throw new Error('offline');
};
const MOON = { id: 'tt0000002', name: 'A Trip to the Moon', year: '1902' };

test('a title in another language is found with an English interface, even by an unofficial name', async () => {
  const get = fakeServices({ '月世界旅行': [{ id: 'tt0000009', name: 'Another Film', year: '1919' }, MOON] }, { tt0000002: ['月世界旅行', 60] });
  const r = await findCandidates(get, '月世界旅行', 'en');
  assert.equal(r.list[0].imdb, 'tt0000002'); assert.ok(r.list[0].sure);
});

test('of two works with one name, the better known leads', async () => {
  const get = fakeServices({ 'Viaje a la Luna': [{ id: 'tt0000008', name: 'Viaje a la Luna', year: '1912' }, MOON] }, { tt0000002: ['Viaje a la Luna|El viaje a la Luna', 80] });
  assert.equal((await findCandidates(get, 'Viaje a la Luna', 'en')).list[0].imdb, 'tt0000002');
});

test('a badly misspelt title is offered as similar, never claimed', async () => {
  const get = fakeServices({ Metropolus: [{ id: 'tt0000004', name: 'Metropolis', year: '1927' }], 'Metropolis 2': [{ id: 'tt0000005', name: 'The City Returns', year: '1929' }] }, { tt0000005: ['Metropolis 2', 60] });
  const r = await findCandidates(get, 'Metropolus 2 Retrun', 'en');
  assert.equal(r.list.length, 0); assert.equal(r.similar[0].imdb, 'tt0000005'); assert.equal(r.similar[0].sure, false);
});

test('in scripts without spaces, a name that only contains the title is no match', async () => {
  const get = fakeServices({ '物語': [{ id: 'tt0000007', name: 'Another Story', year: '1925' }] }, { tt0000007: ['源氏物語', 2] });
  assert.equal((await findCandidates(get, '物語', 'en')).list.length, 0);
});

test('a daily programme: the panel is about the day on screen, else the nearest one', () => {
  const at = (d: number) => ({ s: new Date(2026, 4, d, 22).getTime(), e: new Date(2026, 4, d, 23).getTime(), t: 'Evening News' }), days = [at(10), at(11), at(12)], now = new Date(2026, 4, 11, 22, 30).getTime();
  assert.equal(sameProgramme(days, '22:00', now), days[1]);
  assert.equal(sameProgramme(days, '10 May · 22:00–23:00', now), days[0]);
  assert.equal(sameProgramme([], '22:00', now), undefined);
});

test('a misspelt guide title is not used as the name on the card, another language is', async () => {
  const get = async (u: string): Promise<unknown> => { if (u.includes('/meta/')) return { meta: { id: /tt\d+/.exec(u)![0], name: 'Treasure Island', type: 'series' } }; if (u.includes('sparql')) return { results: { bindings: [] } }; throw new Error('offline'); };
  const c = { kind: 'series' as const, name: 'Treasure Island', src: 'cinemeta' as const, sure: true };
  assert.equal((await details(get, { ...c, imdb: 'tt0000010' }, 'de', 'Tresure Island')).name, 'Treasure Island');
  assert.equal((await details(get, { ...c, imdb: 'tt0000011' }, 'pt', 'A Ilha do Tesouro')).name, 'A Ilha do Tesouro');
});

test('the big panel always has a button when the small one had', async () => {
  const { bigButton } = await import('./flow.ts');
  for (const cut of [false, true]) for (const short of [false, true]) for (const ended of [false, true]) assert.equal(!!bigButton(cut, short, ended), cut || short, JSON.stringify({ cut, short, ended }));
  assert.equal(bigButton(false, true, false), 'more');   // the databases may have the whole text
  assert.equal(bigButton(false, true, true), 'less');    // they were asked: the way back stays
  assert.equal(bigButton(true, false, true), 'less');
});
