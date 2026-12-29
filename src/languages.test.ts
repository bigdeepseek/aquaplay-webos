// Every language AquaPlay speaks has the same share of the bridge: each check runs over all of them.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { hookAdult } from './bridge/adult.ts';
import { PLACEHOLDER } from './extras/info/programme.ts';
import { genresIn } from './extras/info/sources/translate.ts';
import { classify, genreFromText, parseTitle } from './extras/info/title.ts';
import { GENRES, isCounter, LANGUAGES, PANEL, wordsIn } from './languages.ts';

const langs = Object.keys(LANGUAGES);

test('26 languages in alphabetical order, each complete', () => {
  assert.equal(langs.length, 26);
  assert.deepEqual(langs, [...langs].sort());
  for (const l of langs) {
    for (const [field, text] of Object.entries(LANGUAGES[l])) assert.ok(text && !text.split('|').includes(''), `${l} ${field}`);
    assert.deepEqual([wordsIn(l, 'button').length, wordsIn(l, 'panel').length, wordsIn(l, 'genres').length], [2, PANEL.length, GENRES.length], l);
  }
  assert.deepEqual(wordsIn('xx', 'button'), wordsIn('en', 'button'), 'a language AquaPlay does not have: English');
});

test('season and episode, before and after the number', () => {
  for (const l of langs) for (const season of wordsIn(l, 'season')) for (const episode of wordsIn(l, 'episode')) {
    const titles = [`Faust 2. ${season} 5. ${episode}`];
    if (!isCounter(season) && !isCounter(episode)) titles.push(`Faust. ${season} 2. ${episode} 5`);
    for (const t of titles) { const p = parseTitle(t); assert.deepEqual([p.query, p.kind, p.season, p.episode], ['Faust', 'series', 2, 5], `${l}: ${t}`); }
  }
});

test('film and series in front of a title', () => {
  for (const l of langs) for (const [field, kind] of [['film', 'movie'], ['series', 'series']] as const) {
    const p = parseTitle(`${wordsIn(l, field)[0]}: Faust`);
    assert.deepEqual([p.query, p.kind], ['Faust', kind], l);
  }
});

test('TV programmes, empty guide entries, genres and adult groups', () => {
  const win = { U: { isAdult: (_: { group?: string; name?: string }) => false } };
  hookAdult(win);
  for (const l of langs) {
    for (const w of wordsIn(l, 'show')) assert.equal(classify(parseTitle(w), w), 'show', `${l}: ${w}`);
    for (const w of wordsIn(l, 'empty')) assert.ok(PLACEHOLDER.test(w), `${l}: ${w}`);
    for (const w of wordsIn(l, 'adult')) assert.ok(win.U.isAdult({ group: w, name: 'Channel 1' }), `${l}: ${w}`);
    assert.deepEqual(genresIn(['Comedy', 'Action & Adventure', 'Unknown'], l), [3, 0, 1].map((i) => wordsIn(l, 'genres')[i]), l);
    assert.equal(genreFromText(wordsIn(l, 'genres')[GENRES.indexOf('Animation')]), 'animation', l);
    assert.equal(genreFromText(wordsIn(l, 'genres')[GENRES.indexOf('Documentary')]), 'documentary', l);
  }
  assert.equal(genresIn(['Unknown'], 'en'), null);
  assert.equal(win.U.isAdult({ group: 'Kids', name: 'Cartoons' }), false);
});
