// TMDB through "The Movie Database Addon", a public community API (its host supplies the
// TMDB key). Already in the interface language.
import { cardOf, factsOf, getMeta, searchCatalogs } from './catalog.ts';
import { blank, type Source } from './source.ts';
import { translatePlot } from './translate.ts';

const tmdbLang = (l: string) => ({ en: 'en-US', ar: 'ar-SA', cs: 'cs-CZ', de: 'de-DE', el: 'el-GR', fa: 'fa-IR', he: 'he-IL', hi: 'hi-IN', id: 'id-ID', ja: 'ja-JP', ko: 'ko-KR', pt: 'pt-BR', ro: 'ro-RO', ru: 'ru-RU', sv: 'sv-SE', uk: 'uk-UA', vi: 'vi-VN', zh: 'zh-CN' } as Record<string, string>)[l] || `${l}-${l.toUpperCase()}`;
const base = (lang: string) => `https://tmdb.elfhosted.com/${encodeURIComponent(JSON.stringify({ language: tmdbLang(lang) }))}`;
const IDS = /^tmdb:\d+$/;

export const tmdb: Source = {
  id: 'tmdb', ids: IDS, timeout: 4000,      // a community server, at times very slow
  search: (get, query, lang, kind) => searchCatalogs(get, base(lang), 'tmdb.search', query, 'tmdb', IDS, kind),
  facts: async (get, c, lang) => factsOf(await getMeta(get, base(lang), c.kind, c.imdb)),
  card: async ({ get, candidate: c, lang }) => {
    const meta = (l: string) => getMeta(get, base(l), c.kind, c.imdb).catch(() => null);
    const m = await meta(lang);
    if (!m) return { card: blank(c, ['TMDB']), whole: false };
    const card = { ...cardOf(m, c.kind, lang, 'TMDB'), imdb: c.imdb, name: m.name || c.name, poster: m.poster || c.poster };
    const en = !card.plot && lang !== 'en' ? await meta('en') : null;
    if (en && en.description) await translatePlot(get, card, en.description, 'en', lang);
    return { card, whole: true };
  },
};
