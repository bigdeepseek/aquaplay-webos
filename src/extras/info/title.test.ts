import { test } from 'node:test';
import assert from 'node:assert/strict';
import { parseTitle, similarity } from './title.ts';

// Real guide titles as seen in public IPTV programme guides.
const cases: [string, Partial<ReturnType<typeof parseTitle>>][] = [
  ['Breaking Bad S05E14', { query: 'Breaking Bad', kind: 'series', season: 5, episode: 14 }],
  ['Dark. Staffel 3. Folge 8', { query: 'Dark', season: 3, episode: 8 }],
  ['Tagesschau (Untertitel)', { query: 'Tagesschau' }],
  ['Der Bergdoktor (16+)', { query: 'Der Bergdoktor' }],
  ['Tatort: Borowski und das Haus am Meer', { query: 'Tatort: Borowski und das Haus am Meer' }],
  ['La Casa de Papel. Temporada 2. Episodio 5', { query: 'La Casa de Papel', season: 2, episode: 5 }],
  ['Dix pour cent. Saison 4. Épisode 2', { query: 'Dix pour cent', season: 4, episode: 2 }],
  ['Gomorra. Stagione 3', { query: 'Gomorra', season: 3 }],
  ['Wataha. Sezon 2. Odcinek 6', { query: 'Wataha', season: 2, episode: 6 }],
  ['Амели (2001)', { query: 'Амели', year: 2001 }],
  ['т/с Мосгаз. Метроном', { query: 'Мосгаз. Метроном', kind: 'series' }],
  ['т/с Фарго ┊ 7', { query: 'Фарго', kind: 'series', episode: 7, season: undefined }],
  ['т/с Мосгаз. Метроном ┆ 4', { query: 'Мосгаз. Метроном', episode: 4 }],
  ['х/ф Криминальное чтиво', { query: 'Криминальное чтиво', kind: 'movie' }],
  ['Санта-Барбара. Сезон 10. 393-я серия', { query: 'Санта-Барбара', kind: 'series', season: 10, episode: 393 }],
  ['Расследования Мёрдока. Сезон 17. 19-я серия - Самая неожиданная связь', { query: 'Расследования Мёрдока', season: 17, episode: 19 }],
  ['Скорая помощь (11-я серия)', { query: 'Скорая помощь', kind: 'series', episode: 11 }],
  ['т/с Шерлок (Пустой катафалк)', { query: 'Шерлок', kind: 'series' }],
  ['т/с Отчаянные домохозяйки 6 Баллада о Буте', { query: 'Отчаянные домохозяйки', kind: 'series', season: 6 }],
  ['т/с Резидент 4 После бури', { query: 'Резидент', season: 4 }],
  ['«Голос»', { query: 'Голос' }],
  ['Вечерние новости (с субтитрами)', { query: 'Вечерние новости' }],
  ['⋗ Bayern – Dortmund. Bundesliga. 2026/27', { query: 'Bayern – Dortmund. Bundesliga. 2026/27' }],
  ['д/с Планета Земля', { query: 'Планета Земля', kind: 'series' }],
];

for (const [raw, want] of cases) {
  test(`parseTitle: ${raw}`, () => {
    const got = parseTitle(raw);
    for (const k of Object.keys(want) as (keyof typeof want)[]) assert.deepEqual(got[k], want[k], `${k} of "${raw}"`);
  });
}

test('shorter fallbacks cover episode titles and subtitles', () => {
  assert.deepEqual(parseTitle('х/ф Уроки химии. Молекулы вкуса').fallbacks, ['Уроки химии']);
  assert.deepEqual(parseTitle('Tatort: Borowski und das Haus am Meer').fallbacks, ['Tatort']);
});

test('similarity compares names across Cyrillic and Latin', () => {
  assert.ok(similarity('Breaking Bad', 'Breaking Bad') === 1);
  assert.ok(similarity('Мосгаз. Метроном', 'Mosgaz. Metronom') > 0.85);
  assert.ok(similarity('Комиссар Рекс', 'Komissar Reks') > 0.7);
  assert.ok(similarity('Мосгаз', 'Breaking Bad') < 0.2);
});

test('nameScore rejects a longer title that only starts like the guide title', async () => {
  const { nameScore } = await import('./title.ts');
  assert.ok(nameScore('Ironiya Sudby Prodolzhenie', 'Ирония судьбы') < 0.7);
  assert.ok(nameScore('Nochnoy dozor', 'Ночной') < 0.7);
  assert.ok(nameScore('Mosgaz. Metronom', 'Мосгаз. Метроном') > 0.85);
  assert.ok(nameScore('Komissar Reks', 'Комиссар Рекс') > 0.7);
});

test('rank: a film cannot win when the guide says series (regression: a series name that is also a 2009 film)', async () => {
  const { rank } = await import('./lookup.ts');
  const p = parseTitle('Шерлок. Сезон 1. 1-я серия');
  assert.ok(rank([{ imdb: 'tt1', name: 'Шерлок', kind: 'movie', year: 2009, src: 'wikidata', pos: 0 }], p).every((c) => !c.sure));
  assert.equal(rank([{ imdb: 'tt2', name: 'Sherlock', kind: 'series', src: 'cinemeta', pos: 0 }], p)[0].imdb, 'tt2');
});

test('description evidence: names across scripts and years pick the right film (regression: a remade namesake)', async () => {
  const { rank } = await import('./lookup.ts');
  const { evidence, peopleHits } = await import('./title.ts');
  const desc = 'Суперагент Сил охотится на картель. Реж.: Майкл Доуз. В ролях: Дейв Батиста, Бобби Каннавале, София Лиллис. США, 2025.';
  const ev = evidence(desc);
  assert.deepEqual(ev.years, [2025]);
  assert.equal(peopleHits(['Dave Bautista', 'Bobby Cannavale', 'Michael Dowse'], ev), 3);
  const p = parseTitle('х/ф Джекпот');
  const cands = [
    { imdb: 'tt1', name: 'Jackpot!', year: 2024, kind: 'movie' as const, src: 'cinemeta' as const, pos: 0 },
    { imdb: 'tt2', name: 'Trap House', year: 2025, kind: 'movie' as const, src: 'cinemeta' as const, pos: 1 },
  ];
  const people = { tt1: ['Awkwafina', 'John Cena'], tt2: ['Dave Bautista', 'Bobby Cannavale', 'Michael Dowse'] };
  const r = rank(cands, p, ev, people);
  assert.equal(r[0].imdb, 'tt2');
  assert.equal(r[0].sure, true);
  assert.ok(r.every((c, i) => i === 0 || !c.sure), 'the others are only alternatives');
});

test('skeleton matches names across Cyrillic and Latin', async () => {
  const { skeleton } = await import('./title.ts');
  for (const [a, b] of [['Батиста', 'Bautista'], ['Каннавале', 'Cannavale'], ['Доуз', 'Dowse'], ['Лиллис', 'Lillis']]) assert.equal(skeleton(a), skeleton(b), `${a} ~ ${b}`);
  assert.notEqual(skeleton('Батиста'), skeleton('Cena'));
});

test('localName prefers the title Wikipedia uses, without disambiguation', async () => {
  const { localName } = await import('./lookup.ts');
  assert.equal(localName('Притон (фильм)', '«Джекпот» — экшен-триллер режиссёра Майкла Дауса'), 'Джекпот');
  assert.equal(localName('Во все тяжкие (телесериал)', undefined), 'Во все тяжкие');
  assert.equal(localName('Коми́ссар Рекс (телесериал)', '«Коми́ссар Рекс» — австрийский сериал'), 'Комиссар Рекс');
});

test('empty and odd inputs never throw', async () => {
  const { rank } = await import('./lookup.ts');
  const { evidence, peopleHits, nameScore } = await import('./title.ts');
  for (const raw of ['', '   ', '—', '(16+)', 'т/с', '«»', '2025']) {
    const p = parseTitle(raw);
    assert.equal(typeof p.query, 'string');
    assert.deepEqual(rank([], p), []);
  }
  assert.deepEqual(evidence(undefined), { years: [], words: [] });
  assert.equal(peopleHits([], evidence('')), 0);
  assert.equal(nameScore('', ''), 0);
});

test('guide placeholders are not looked up', async () => {
  const { PLACEHOLDER } = await import('./index.ts');
  for (const t of ['No information', 'no programme', 'Keine Informationen', 'Sin datos', 'Brak danych', 'Bilgi yok', 'Нет данных', 'Программа не указана', '—', '', '...', 'N/A']) assert.ok(PLACEHOLDER.test(t), t);
  for (const t of ['Джекпот', 'Breaking Bad', 'Новости', 'N.C.I.S.']) assert.ok(!PLACEHOLDER.test(t), t);
});

test('popup output is in the interface language even when sources only have English', async () => {
  const { details } = await import('./lookup.ts');
  const calls: string[] = [];
  const get = async (url: string): Promise<unknown> => {
    calls.push(url);
    if (url.includes('cinemeta')) return { meta: { id: 'tt9', name: 'Sluzhebnyy roman', type: 'series', genres: ['Comedy', 'Drama'], description: 'A guest arrives.', cast: ['Ivan Petrov'] } };
    if (url.includes('wikidata')) return { results: { bindings: [] } };      // nothing in the interface language
    if (url.includes('mymemory')) return { responseStatus: 200, responseData: { translatedText: 'Приезжает гость.' } };
    throw new Error('unexpected ' + url);
  };
  const d = await details(get, { imdb: 'tt9', name: 'Sluzhebnyy roman', kind: 'series', sure: true }, 'ru', undefined, 'Служебный роман');
  assert.equal(d.name, 'Служебный роман');
  assert.equal(d.originalName, 'Sluzhebnyy roman');
  assert.deepEqual(d.genres, ['комедия', 'драма']);
  assert.equal(d.plot, 'Приезжает гость.');
  assert.equal(d.machine, true);
  assert.ok(calls.some((u) => u.includes('langpair=en|ru')));
});

test('switching the interface language switches the output language (cache is per language)', async () => {
  const { details } = await import('./lookup.ts');
  const get = async (url: string): Promise<unknown> => {
    if (url.includes('cinemeta')) return { meta: { id: 'tt8', name: 'Show', type: 'series', genres: ['Drama'], description: 'Hello.' } };
    if (url.includes('wikidata')) return { results: { bindings: [] } };
    if (url.includes('mymemory')) return { responseStatus: 200, responseData: { translatedText: url.includes('|de') ? 'Hallo.' : 'Привет.' } };
    throw new Error(url);
  };
  assert.equal((await details(get, { imdb: 'tt8', name: 'Show', kind: 'series' }, 'ru')).plot, 'Привет.');
  assert.equal((await details(get, { imdb: 'tt8', name: 'Show', kind: 'series' }, 'de')).plot, 'Hallo.');
  assert.deepEqual((await details(get, { imdb: 'tt8', name: 'Show', kind: 'series' }, 'de')).genres, ['Drama']);
});

test('classify: films, series and TV programmes from guide signals', async () => {
  const { classify } = await import('./title.ts');
  const k = (t: string, d?: string) => classify(parseTitle(t), t, d);
  assert.equal(k('х/ф Джекпот'), 'movie');
  assert.equal(k('Санта-Барбара. Сезон 10. 393-я серия'), 'series');
  assert.equal(k('ZDF Magazin Royale'), 'show');
  assert.equal(k('Вечерние новости (с субтитрами)'), 'show');
  assert.equal(k('Кто хочет стать миллионером?', 'Телеигра.'), 'show');
  assert.equal(k('Breaking Bad'), undefined);
  assert.equal(k('Как это устроено', 'Как делают привычные вещи? Познавательная программа рассказывает историю еды.'), 'show');
  assert.equal(k('х/ф Как это устроено', 'Познавательная программа.'), 'movie', 'an explicit х/ф still wins');
});

test('a TV programme is looked up in Wikipedia, not matched to a film', async () => {
  const { findCandidates, details } = await import('./lookup.ts');
  const get = async (url: string): Promise<unknown> => {
    if (url.includes('query.wikidata.org')) return { results: { bindings: [{ item: { value: 'http://www.wikidata.org/entity/Q7408599' }, label: { value: 'Кто хочет стать миллионером?' }, desc: { value: 'телеигра' }, article: { value: 'https://ru.wikipedia.org/wiki/%D0%9A%D1%82%D0%BE' }, types: { value: 'Q1186616' } }] } };
    if (url.includes('cinemeta')) return { metas: [{ id: 'tt1', name: 'Who Wants to Be a Millionaire', type: 'movie', releaseInfo: '1990' }] };
    if (url.includes('wikipedia.org/api')) return { extract: '«Кто хочет стать миллионером?» — телеигра.', thumbnail: { source: 'https://upload.wikimedia.org/x.jpg' } };
    throw new Error(url);
  };
  const { list } = await findCandidates(get, 'Кто хочет стать миллионером?', 'ru', 'Телеигра.');
  assert.equal(list[0].imdb, 'wd:Q7408599');
  assert.ok(list.every((c) => c.imdb.indexOf('wd:') === 0 || c.sure));
  const d = await details(get, list[0], 'ru');
  assert.equal(d.kind, 'show');
  assert.equal(d.poster, 'https://upload.wikimedia.org/x.jpg');
  assert.equal(d.plot, '«Кто хочет стать миллионером?» — телеигра.');
});

test('provider marks are stripped from titles shown on the card', async () => {
  const { cleanTitle } = await import('./index.ts');
  assert.equal(cleanTitle('⋗ Кто хочет стать миллионером?'), 'Кто хочет стать миллионером?');
  assert.equal(cleanTitle('★ «Голос»'), '«Голос»');
  assert.equal(cleanTitle('Breaking Bad'), 'Breaking Bad');
});

test('no confident match means no card, and nothing weak is offered (regression: a talk show matched to a foreign film)', async () => {
  const { findCandidates } = await import('./lookup.ts');
  const get = async (url: string): Promise<unknown> => {
    if (url.includes('tmdb')) return { metas: [] };
    if (url.includes('cinemeta') && url.includes('/catalog/')) return { metas: [{ id: 'tt7', name: 'The Most Important Thing', type: 'movie', releaseInfo: '2014' }, { id: 'tt8', name: 'O samom vazhnom', type: 'movie', releaseInfo: '2009' }] };
    if (url.includes('cinemeta')) return { meta: { id: 'tt7', name: 'x', cast: [] } };
    if (url.includes('wikidata')) return { results: { bindings: [] } };
    throw new Error(url);
  };
  const { list, similar } = await findCandidates(get, 'Самое важное – семья', 'ru', 'Ток-шоу.');
  assert.deepEqual(list, []);
  assert.deepEqual(similar, [], 'different names are not even "similar"');
});

test('a failed lookup is not cached: a retry really retries (regression: empty results for a week)', async () => {
  const { findCandidates } = await import('./lookup.ts');
  let down = true, calls = 0;
  const get = async (url: string): Promise<unknown> => {
    calls++;
    if (down) throw new Error('HTTP 429');
    if (url.includes('cinemeta') && url.includes('/catalog/')) return { metas: [{ id: 'tt42', name: 'Retry Film', type: 'movie', releaseInfo: '2020' }] };
    if (url.includes('cinemeta')) return { meta: { id: 'tt42', name: 'Retry Film', cast: [] } };
    return { results: { bindings: [] } };
  };
  await assert.rejects(findCandidates(get, 'х/ф Retry Film', 'ru'));
  down = false;
  const before = calls;
  const { list } = await findCandidates(get, 'х/ф Retry Film', 'ru');
  assert.ok(calls > before, 'it asked again');
  assert.equal(list[0].imdb, 'tt42');
});

test("TV programme picture: Wikipedia's lead picture beats Wikidata's generic photo (regression: a news programme)", async () => {
  const { showDetails } = await import('./sources.ts');
  const get = async (url: string): Promise<unknown> => {
    if (url.includes('wikipedia.org/api')) return { extract: '„heute“ — Nachrichtensendung.', thumbnail: { source: 'https://up/logo.png' } };
    throw new Error(url);
  };
  const d = await showDetails(get, { imdb: 'wd:Q1', name: 'heute', kind: 'show', article: 'https://de.wikipedia.org/wiki/X', photo: 'https://commons/studio-photo.jpg' });
  assert.equal(d.poster, 'https://up/logo.png');
  const failing = async (): Promise<unknown> => { throw new Error('HTTP 429'); };
  const d2 = await showDetails(failing, { imdb: 'wd:Q1', name: 'heute', kind: 'show', article: 'https://de.wikipedia.org/wiki/X', photo: 'https://commons/p.jpg' });
  assert.equal(d2.partial, true, 'a failed request is marked, so it is not cached');
});

test('rank: the airing, same-script series beats an older transliterated namesake (regression: an airing series vs a 2012 namesake)', async () => {
  const { rank } = await import('./lookup.ts');
  const p = parseTitle('т/с Фарго ┊ 7');
  const r = rank([
    { imdb: 'tt1', name: 'Fargo', year: 2012, kind: 'series', src: 'cinemeta', pos: 0 },
    { imdb: 'tmdb:2', name: 'Фарго', year: new Date().getFullYear(), kind: 'series', src: 'tmdb', pos: 1, ongoing: true },
  ], p);
  assert.equal(r[0].imdb, 'tmdb:2');
});

test('old cache formats are removed; the current one and other data stay (regression: 7 stale keys)', async () => {
  const { dropStaleCaches, CACHE_KEY } = await import('./lookup.ts');
  const m = new Map<string, string>([['webos.info.cache.v1', 'x'], ['webos.info.cache.v6', 'x'], [CACHE_KEY, 'keep'], ['other.app.state', 'keep']]);
  const s = { get length() { return m.size; }, key: (i: number) => [...m.keys()][i] ?? null, getItem: (k: string) => m.get(k) ?? null, setItem: (k: string, v: string) => void m.set(k, v), removeItem: (k: string) => void m.delete(k), clear: () => m.clear() } as Storage;
  assert.equal(dropStaleCaches(s), 2);
  assert.deepEqual([...m.keys()].sort(), ['other.app.state', CACHE_KEY].sort());
});

test('quality gate: a match with no picture and no real description adds nothing (regression: a 1996 namesake)', async () => {
  const { adds } = await import('./lookup.ts');
  const base = { imdb: 'tt1', kind: 'series' as const, name: 'Wie es funktioniert', genres: [], cast: [], director: [], source: [] };
  assert.equal(adds({ ...base, year: '1996' }), false);
  assert.equal(adds({ ...base, plot: 'Short.' }), false);
  assert.equal(adds({ ...base, plot: 'Познавательная программа об устройстве привычных вещей.' }), true);
  assert.equal(adds({ ...base, poster: 'https://x/p.jpg' }), true);
  assert.equal(adds({ ...base, poster: 'https://x/missing.jpg' }, false), false, 'an image address alone is not a picture');
});

test('м/ф prefers the animated film over a live-action namesake (regression: a remade classic)', async () => {
  const { rank } = await import('./lookup.ts');
  const p = parseTitle('м/ф Король Лев');
  assert.equal(p.genre, 'animation');
  const cands = [
    { imdb: 'tt1', name: 'Король Лев', year: 2019, kind: 'movie' as const, src: 'tmdb' as const, pos: 0 },
    { imdb: 'tt2', name: 'Король Лев', year: 1994, kind: 'movie' as const, src: 'tmdb' as const, pos: 1 },
  ];
  const r = rank(cands, p, undefined, undefined, { tt1: ['драма', 'приключения'], tt2: ['мультфильм', 'приключения'] });
  assert.equal(r[0].imdb, 'tt2');
});

test('д/с and д/ф prefer documentaries; the description can say it too', async () => {
  const { rank } = await import('./lookup.ts');
  const { genreFromText } = await import('./title.ts');
  assert.equal(parseTitle('д/с Прогулки с динозаврами').genre, 'documentary');
  assert.equal(parseTitle('д/ф Океаны').genre, 'documentary');
  assert.equal(parseTitle('т/с Фарго').genre, undefined);
  assert.equal(genreFromText('Документальный цикл о технике. Ведущий…'), 'documentary');
  assert.equal(genreFromText('Мультфильм для всей семьи.'), 'animation');
  const p = parseTitle('д/с Великие изобретения');
  const r = rank([
    { imdb: 'tt1', name: 'Великие изобретения', kind: 'series' as const, src: 'tmdb' as const, pos: 0 },
    { imdb: 'tt2', name: 'Великие изобретения', kind: 'series' as const, src: 'tmdb' as const, pos: 1 },
  ], p, undefined, undefined, { tt1: ['комедия'], tt2: ['документальный'] });
  assert.equal(r[0].imdb, 'tt2');
});
