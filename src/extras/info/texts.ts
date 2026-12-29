// Words of the info panel and the one rule about shortened text.
import { PANEL, wordsIn } from '../../languages.ts';

/** A word of the panel that AquaPlay itself does not have, in the interface language. */
export const ownWord = (lang: string, word: string): string | undefined => wordsIn(lang, 'panel')[PANEL.indexOf(word)];

/** Labels of the expand button: [more, less]. */
export const expandWords = (lang: string): string[] => wordsIn(lang, 'button');

/** Guides and databases often send text already shortened, ending in dots: null when it is whole, else the text without them. */
export const shortened = (s: string): string | null => { const m = /^([\s\S]*?)\s*(?:\.{3,}|…)[\s.…]*$/.exec(s); return (m && m[1]) || null; };
