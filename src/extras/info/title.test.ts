// Works are long in the public domain or made up, and so are the people in them.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { classify, evidence, genreFromText, misspelt, nameScore, parseTitle, peopleHits, similarity, skeleton, titleLang } from './title.ts';
import { CASES, read } from './title.cases.ts';
import { shortened } from './texts.ts';
import { cleanTitle, PLACEHOLDER, sameProgramme } from './programme.ts';
import { adds, CACHE_KEY, details, dropStaleCaches, findCandidates, rank } from './lookup.ts';
import { localName, programmes, showDetails, wikidata, wikidataNames, wikiLocalized } from './sources/wikidata.ts';
import { fakeWikidata, item } from './sources/wikidata.fake.ts';

for (const c of CASES) test(`reads: ${c[0]}`, () => assert.deepEqual(read(c), c[1]));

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
  assert.equal(localName(undefined, '"The Traveller: «Night Train»" is a play'), 'The Traveller: «Night Train»', 'a quote inside the title');
  assert.equal(localName(undefined, '„Faust“ ist ein Stummfilm'), 'Faust');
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
  if (url.includes('wikidata')) return {};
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
    if (url.includes('www.wikidata.org')) return fakeWikidata([item('Q1', { P31: ['Q1186616'] }, { labels: { en: { value: 'One Hundred Questions' } }, descriptions: { en: { value: 'game show' } }, sitelinks: { enwiki: { title: 'X' } } })])(url);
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
    return { metas: [] };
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
    return {};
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
  const wikidata = fakeWikidata(Object.keys(names).map((id, i) => item('Q' + (i + 1), { P345: [id] }, { labels: Object.fromEntries(['en', 'es', 'ja', 'de'].map((l) => [l, { value: names[id][0].split('|')[0] }])), aliases: { en: names[id][0].split('|').map((value) => ({ value })) },
    sitelinks: Object.fromEntries(Array.from({ length: names[id][1] }, (_, n) => ['wiki' + n, { title: '' }])) })))(url);
  if (wikidata) return wikidata;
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
  const get = async (u: string): Promise<unknown> => { if (u.includes('/meta/')) return { meta: { id: /tt\d+/.exec(u)![0], name: 'Treasure Island', type: 'series' } }; if (u.includes('wikidata')) return {}; throw new Error('offline'); };
  const c = { kind: 'series' as const, name: 'Treasure Island', src: 'cinemeta' as const, sure: true };
  assert.equal((await details(get, { ...c, imdb: 'tt0000010' }, 'de', 'Tresure Island')).name, 'Treasure Island');
  assert.equal((await details(get, { ...c, imdb: 'tt0000011' }, 'pt', 'A Ilha do Tesouro')).name, 'A Ilha do Tesouro');
});

const text = (value: string) => ({ value });
const FAUST = item('Q10', { P345: ['tt0000020'], P31: ['Q11424'], P577: ['+1926-10-14T00:00:00Z', '+1926-08-26T00:00:00Z'], P136: ['Q11', 'Q12'], P57: ['Q13'], P161: ['Q14', 'Q15'] },
  { labels: { en: text('Faust'), it: text('Faust (film)') }, aliases: { it: [text('Il dottor Faust')] }, sitelinks: { enwiki: { title: 'Faust' }, itwiki: { title: 'Faust' } } });
const PEOPLE = [['Q11', 'fantastico'], ['Q13', 'Regista Uno'], ['Q15', 'Attore Due']].map(([id, name]) => item(id, {}, { labels: { it: text(name) } })).concat(item('Q12', {}), item('Q14', {}));
const known = async (url: string): Promise<unknown> => fakeWikidata([FAUST, ...PEOPLE])(url) || { extract: 'Faust e un film muto.' };

test('Wikidata finds a work by name, with its first release and IMDb id', async () => {
  assert.deepEqual(await wikidata.search(known, 'Il dottor Faust', 'it'), [{ imdb: 'tt0000020', name: 'Faust (film)', year: 1926, kind: 'movie', src: 'wikidata', pos: 0 }]);
  assert.deepEqual(await wikidata.search(known, 'Nothing Like It', 'it'), []);
  assert.deepEqual(await programmes.search(known, 'Il dottor Faust', 'it'), [], 'a film is no programme');
});

test('Wikidata localizes a card: names without a label in the language are left out', async () => {
  assert.deepEqual(await wikiLocalized(known, 'tt0000020', 'it'), { wikidata: 'Q10', name: 'Faust (film)', genres: ['fantastico'], director: ['Regista Uno'], cast: ['Attore Due'], plot: 'Faust e un film muto.', plotLang: 'it' });
  assert.equal((await wikiLocalized(known, 'tt0000020', 'tr')).name, 'Faust', 'English when the language has none');
  assert.deepEqual(await wikiLocalized(known, 'tt0000021', 'it'), {});
});

test('Wikidata tells the other names of several works at once', async () => {
  assert.deepEqual(await wikidataNames(known, ['tt0000020', 'tt0000021', 'wd:Q1'], ['it', 'en']), { tt0000020: { names: ['Faust (film)', 'Il dottor Faust', 'Faust'], known: 2 } });
});

test('Wikidata: preferred values win, deprecated ones are ignored', async () => {
  const claim = (value: string, rank: string) => ({ rank, mainsnak: { datavalue: { value } } });
  const search = (P345: ReturnType<typeof claim>[]) => wikidata.search(async (u) => fakeWikidata([{ id: 'Q1', labels: { en: text('Faust') }, claims: { P345 } }])(u), 'Faust', 'en');
  assert.equal((await search([claim('tt1', 'normal'), claim('tt2', 'preferred')]))[0].imdb, 'tt2');
  assert.deepEqual(await search([claim('tt3', 'deprecated')]), []);
});

test('Wikidata refusing with an error in its answer is a failure, not "nothing found"', async () => {
  await assert.rejects(wikidata.search(async () => ({ error: { code: 'ratelimited' } }), 'Faust', 'en'), /ratelimited/);
});

test('a series the guide calls a film, with its season as a number, is found when the description agrees', async () => {
  const get = async (url: string): Promise<unknown> => {
    const u = decodeURIComponent(url);
    if (u.includes('/catalog/series/top/') && /search=The Night Train\./.test(u)) return { metas: [{ id: 'tt0000030', name: 'The Night Train', releaseInfo: '1912', type: 'series' }] };
    if (u.includes('/catalog/')) return { metas: [] };
    if (u.includes('/meta/')) return { meta: { id: 'tt0000030', name: 'The Night Train', type: 'series', cast: ['Ada Harker', 'Ben Miller'] } };
    return {};
  };
  const first = async (title: string, desc?: string) => (await findCandidates(get, title, 'en', desc)).list[0]?.imdb;
  assert.equal(await first('Film: The Night Train 2', 'A guest boards. 1912'), 'tt0000030', 'the year agrees');
  assert.equal(await first('Film: The Night Train 2', 'A guest boards. Cast: Ada Harker, Ben Miller'), 'tt0000030', 'the cast agrees');
  assert.equal(await first('Film: The Night Train 2', 'A guest boards. 1925'), undefined, 'another year');
  assert.equal(await first('Film: The Night Train 2'), undefined, 'nothing to go by');
});

test('a title is shortened word by word in any script, down to two words', async () => {
  const { shorter } = await import('./title.ts');
  assert.deepEqual(shorter('The Night Train, Part Two'), ['The Night Train, Part', 'The Night Train', 'The Night']);
  assert.deepEqual(shorter('ألف ليلة وليلة'), ['ألف ليلة']);
  assert.deepEqual(shorter('Two Words'), []);
  for (const t of ['竹取物語の新しい夜', 'พระอภัยมณีตอนใหม่']) { const all = shorter(t); assert.ok(all.length && all.every((x) => t.startsWith(x) && x.length < t.length), t + ': ' + all); }
});

test('a title with words of the guide at its end is offered as similar, never claimed', async () => {
  const get = fakeServices({ 'The Sunken Bell': [{ id: 'tt0000040', name: 'The Sunken Bell', year: '1915' }] }, {});
  const r = await findCandidates(get, 'The Sunken Bell restored version', 'en');
  assert.deepEqual([r.list.length, r.similar.map((c) => [c.imdb, c.sure])], [0, [['tt0000040', false]]]);
  assert.deepEqual((await findCandidates(get, 'Quite Another Story Altogether', 'en')).similar, []);
});

test('an unknown word in front, behind or both does not hide a title', async () => {
  const { attempts } = await import('./title.ts');
  assert.deepEqual(attempts('xx Old Sea Bell zz', 2), [['xx Old Sea Bell', 'Old Sea Bell zz'], ['xx Old Sea', 'Old Sea Bell']]);
  assert.deepEqual(attempts('Two Words', 4), []);
  assert.deepEqual(attempts('Bell 1915', 4), [['Bell']], 'one word and a year');
  assert.deepEqual(attempts('xx Bell 1915', 4), [['xx Bell', 'Bell 1915'], ['Bell']]);
  const get = fakeServices({ 'The Sunken Bell': [{ id: 'tt0000040', name: 'The Sunken Bell', year: '1915' }] }, {});
  for (const t of ['xx The Sunken Bell', 'שש The Sunken Bell', 'The Sunken Bell 1 zz', 'नया The Sunken Bell 1 zz'])
    assert.deepEqual((await findCandidates(get, t, 'en')).similar.map((c) => [c.imdb, c.sure]), [['tt0000040', false]], t);
});

test('the only answer to a whole title, under a foreign name: claimed when Wikipedia has title and year, else offered', async () => {
  const works = fakeServices({ 'Die Stadt aus Glas': [{ id: 'tt0000060', name: 'The Glass City', year: '1913' }], 'Zwei Namen': [{ id: 'tt0000061', name: 'One', year: '1913' }, { id: 'tt0000062', name: 'Other', year: '1914' }], Glas: [{ id: 'tt0000060', name: 'The Glass City', year: '1913' }] }, {});
  const find = async (title: string, opening?: string) => {
    const asked: string[] = [];
    const r = await findCandidates(async (u) => {
      if (!u.includes('.wikipedia.org/w/api')) return works(u);
      asked.push(decodeURIComponent(u)); if (!opening) throw new Error('offline');
      return { query: { pages: [{ extract: 'Another article.' }, { extract: opening }] } };
    }, title, 'en', '', true);
    return [r.list.map((c) => c.imdb), r.similar.map((c) => c.imdb), asked.length];
  };
  assert.deepEqual(await find('Film: Die Stadt aus Glas', 'The Glass City (dt. „Die Stadt aus Glas“) ist ein Film von 1913.'), [['tt0000060'], [], 1]);
  assert.deepEqual(await find('Film: Die Stadt aus Glas', 'Die Stadt aus Glas ist ein Film von 1925.'), [[], ['tt0000060'], 1], 'another year');
  assert.deepEqual(await find('Film: Die Stadt aus Glas', 'Die Stadt aus Glasperlen, 1913.'), [[], ['tt0000060'], 1], 'another title');
  assert.deepEqual(await find('Film: Die Stadt aus Glas'), [[], ['tt0000060'], 1], 'Wikipedia is away');
  assert.deepEqual(await find('Film: Zwei Namen', 'Zwei Namen, 1913.'), [[], [], 0], 'two answers tell nothing');
  assert.deepEqual(await find('Film: Glas', 'Glas, 1913.'), [[], [], 0], 'nor does one word');
});

test('a service that says it is busy inside a normal answer is asked once more', async (t) => {
  const { getJson } = await import('./sources/fetch.ts');
  t.mock.timers.enable({ apis: ['setTimeout'] });
  const answers = ['{"error":{"code":"search-too-busy-error"}}', '{"query":1}'], real = globalThis.XMLHttpRequest;
  class Request { status = 200; responseText = ''; onload = () => {}; open() {} setRequestHeader() {} send() { this.responseText = answers.shift()!; this.onload(); } }
  Object.assign(globalThis, { __AQUAPLAY_VERSION__: '1', XMLHttpRequest: Request });
  const got = getJson('https://en.wikipedia.org/x');
  while (answers.length) { await new Promise((r) => setImmediate(r)); t.mock.timers.tick(5000); }
  assert.deepEqual(await got, { query: 1 });
  globalThis.XMLHttpRequest = real;
});

test('a bare year behind a title is believed when it is the work\'s own', async () => {
  const get = fakeServices({ 'The Sunken Bell': [{ id: 'tt0000040', name: 'The Sunken Bell', year: '1915' }] }, {});
  const found = async (t: string) => { const r = await findCandidates(get, t, 'en'); return [r.list.map((c) => c.imdb), r.similar.map((c) => c.imdb)]; };
  assert.deepEqual(await found('Film: The Sunken Bell 1915'), [['tt0000040'], []]);
  assert.deepEqual(await found('Film: The Sunken Bell 1984'), [[], ['tt0000040']], 'another year: only similar');
  assert.deepEqual(await found('The Sunken Bell 1915 zz'), [[], ['tt0000040']]);
});

test('one word and a bare year: found when the year fits, else nothing', async () => {
  const get = fakeServices({ Undine: [{ id: 'tt0000041', name: 'Undine', year: '1916' }] }, {});
  const found = async (t: string) => { const r = await findCandidates(get, t, 'en'); return [r.list.map((c) => c.imdb), r.similar.map((c) => c.imdb)]; };
  assert.deepEqual(await found('Film: Undine 1916'), [['tt0000041'], []]);
  assert.deepEqual(await found('Film: Undine 1917'), [[], ['tt0000041']], 'a year beside it: offered');
  assert.deepEqual(await found('xx Undine 1916'), [[], ['tt0000041']], 'behind an unknown mark: offered');
  assert.deepEqual(await found('Film: Undine 1984'), [[], []], 'one word alone proves nothing');
});

test('one word in front of an unmarked title is a subject, not the name of a work', async () => {
  const get = fakeServices({ Rowing: [{ id: 'tt0000051', name: 'Rowing', year: '1905' }], 'Rowing: Harbour Town - Lake City': [{ id: 'tt0000051', name: 'Rowing', year: '1905' }] }, {});
  assert.deepEqual((await findCandidates(get, 'Rowing: Harbour Town - Lake City', 'en')).list, []);
  assert.equal((await findCandidates(get, 'Film: Rowing: Harbour Town - Lake City', 'en')).list[0]?.imdb, 'tt0000051', 'the guide says it is a film');
  assert.equal((await findCandidates(get, 'Rowing', 'en')).list[0]?.imdb, 'tt0000051', 'the whole title');
});

test('when nothing fits, a word less each time until TMDB knows anything: offered, never claimed, and told', async () => {
  const asked: string[] = [], told: string[] = [];
  const known: Record<string, unknown[]> = { Undine: [{ id: 'tmdb:7', name: 'The Undine Legend', releaseInfo: '1911' }, { id: 'tmdb:8', name: 'Undine', releaseInfo: '1912' }] };
  const get = async (url: string) => { const q = /tmdb\.search\/search=(.*)\.json/.exec(decodeURIComponent(url)); if (q) asked.push(q[1]); return { metas: q && url.includes('/movie/') ? known[q[1]] || [] : [] }; };
  const r = await findCandidates(get, 'Film: Undine Grey Harbour Story', 'en', '', false, (t) => told.push(`${t.part} ${t.loose}`));
  assert.deepEqual([r.list.length, r.similar.map((c) => [c.imdb, c.sure])], [0, [['tmdb:8', false], ['tmdb:7', false]]], 'closest name first');
  assert.equal(asked[asked.length - 1], 'Undine'); assert.deepEqual([told[0], told[told.length - 1]], ['Undine Grey Harbour Story false', 'Undine true']);
  assert.deepEqual((await findCandidates(get, 'Film: Ab Harbour Story', 'en')).similar, [], 'two letters say nothing');
  asked.length = 0; await findCandidates(get, 'News: Undine Harbour', 'en'); assert.ok(asked.indexOf('Undine') < 0, 'news and sport are left alone');
});

test('a shortened local title is recognised when the service answers with the original one', async () => {
  const get = fakeServices({ 'Die Reise zum Mond': [MOON] }, { tt0000002: ['Die Reise zum Mond', 60] });
  assert.deepEqual((await findCandidates(get, 'Die Reise zum Mond neu zz', 'en')).similar.map((c) => [c.imdb, c.sure]), [['tt0000002', false]]);
});

test('a description that opens with season and episode tells a series', () => {
  const read = (title: string, desc?: string) => { const { query, kind, season, episode } = parseTitle(title, desc); return [query, kind, season, episode]; };
  assert.deepEqual(read('Film: Paper Moons 2 zz', 'Season 2, episode 5 "The Letter". A keeper finds a letter.'), ['Paper Moons', 'series', 2, 5]);
  assert.deepEqual(read('Paper Moons', '3. Staffel, 4. Folge. Ein Brief.'), ['Paper Moons', 'series', 3, 4]);
  assert.deepEqual(read('Film: Paper Moons 2', 'A keeper finds a letter. Season 2, episode 5 follows.'), ['Paper Moons 2', 'movie', undefined, undefined]);
  assert.deepEqual(read('Film: Paper Moons 2', 'Season 2 of the year.'), ['Paper Moons 2', 'movie', undefined, undefined]);
  assert.equal(parseTitle('Talk show Paper Moons', 'Season 2, episode 5.').kind, undefined);
});

test('one work found by two services under different names is one match, two works are not', () => {
  const p = parseTitle('Film: Die Reise zum Mond (1902)'), moon = { imdb: 'tt0000002', name: 'A Trip to the Moon', names: ['Die Reise zum Mond'], kind: 'movie' as const, year: 1902, src: 'cinemeta', pos: 0 };
  const other = { ...moon, imdb: 'tmdb:2', name: 'Die Reise zum Mond', names: undefined, src: 'tmdb', poster: 'p' }, ids = (...l: typeof other[]) => rank([moon as typeof other, ...l], p).map((c) => c.imdb).sort();
  assert.equal(ids(other).length, 1);
  assert.equal(rank([moon as typeof other, other], p)[0].poster, 'p', 'the picture of either');
  assert.deepEqual(ids({ ...other, year: 1909 }), ['tmdb:2', 'tt0000002'], 'another year');
  assert.deepEqual(ids({ ...other, kind: 'series' as unknown as 'movie' }), ['tmdb:2', 'tt0000002'], 'another kind');
  assert.deepEqual(ids({ ...other, imdb: 'tt0000003' }), ['tt0000002', 'tt0000003'], 'two ids of one service');
});
