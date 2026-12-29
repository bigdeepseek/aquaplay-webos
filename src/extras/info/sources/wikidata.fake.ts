// A tiny Wikidata for the tests: answers from the given items the way the real one does.
import type { Item } from './wikidata.ts';

/** An item from plain values: { P31: ['Q11424'] }. Ids of items start with Q, everything else is text. */
export const item = (id: string, claims: Record<string, string[]>, rest: Partial<Item> = {}): Item => ({
  id, ...rest,
  claims: Object.fromEntries(Object.entries(claims).map(([p, all]) => [p, all.map((v) => ({ rank: 'normal', mainsnak: { datavalue: { value: /^Q\d+$/.test(v) ? { id: v } : p === 'P577' ? { time: v } : v } } }))])),
});

/** The answer to a request, undefined when it is not for Wikidata. */
export const fakeWikidata = (all: Item[] = []) => (url: string): unknown => {
  const at = new URL(url);
  if (at.hostname !== 'www.wikidata.org') return undefined;
  const ask = (name: string) => at.searchParams.get(name) || '', starts = (i: Item, l: string) => [i.labels?.[l]].concat(i.aliases?.[l] || []).some((n) => n?.value.startsWith(ask('gwbssearch')));
  if (ask('action') === 'wbgetentities') return { entities: Object.fromEntries(all.filter((i) => ask('ids').split('|').includes(i.id)).map((i) => [i.id, i])) };
  const wanted = ask('gsrsearch').split(/[:|]/), found = all.filter((i) => (ask('generator') === 'wbsearch' ? starts(i, ask('gwbslanguage')) || starts(i, 'en')
    : (i.claims?.P345 || []).some((c) => wanted.includes('P345=' + c.mainsnak.datavalue?.value))));
  return { query: { pages: found.map((i, n) => ({ index: n + 1, revisions: [{ slots: { main: { content: JSON.stringify(i) } } }] })).reverse() } };
};
