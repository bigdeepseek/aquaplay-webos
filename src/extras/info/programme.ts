// The programme the viewer is looking at, read from the page (surfaces.ts) and completed from AquaPlay's guide.
import { safe, say, type Aqua, type GuideEntry } from '../../aquaplay.ts';
import { anyOf, everyWord } from '../../languages.ts';
import { currentSurface, visible, type Surface } from './surfaces.ts';

/** What the guide panel shows. */
export interface GuideView { title: string; desc: string; channel?: string; time?: string; logo?: string; ep?: string; progress?: number; left?: string; next?: string }

// Guide fillers that are not a programme: nothing to look up, Info stays AquaPlay's.
export const PLACEHOLDER = new RegExp(`^[\\s\\-–—.…]*$|^\\s*${anyOf(everyWord('empty'), 'whole')}\\s*\\.?\\s*$`, 'iu');

/** The programme the viewer is looking at, from whichever AquaPlay surface is showing. */
export interface Programme extends GuideView { where?: Surface['where'] }

/** Symbols lead some guide titles; LG's font draws them as boxes. */
export const cleanTitle = (s: string) => s.replace(/^[^\p{L}\p{N}«"(]+/u, '').trim();

export function currentProgramme(doc: Document): Programme | null {
  const s = currentSurface(doc);
  if (!s) return null;
  const text = (q?: string) => (q && doc.querySelector(q)?.textContent || '').trim();
  const p: Programme = { where: s.where, title: cleanTitle(text(s.title)), desc: visible(doc.getElementById(s.desc)) ? text('#' + s.desc) : '' };   // a hidden one still holds an older programme's text
  if (s.time) p.time = text(s.time);
  if (s.channel) p.channel = text(s.channel);
  p.logo = (s.logo && doc.querySelector<HTMLElement>(s.logo)?.style.backgroundImage) || undefined;
  return p.title && !PLACEHOLDER.test(p.title) ? p : null;
}

/** A daily programme has one title and hour on many days: the day written on screen decides, else the nearest. */
export function sameProgramme(found: GuideEntry[], time: string | undefined, now: number): GuideEntry | undefined {
  const days = String(time || '').replace(/\d{1,2}[:.]\d{2}/g, ' ').split(/\D+/);
  const that = found.filter((x) => days.indexOf(String(new Date(x.s).getDate())) >= 0);
  const off = (x: GuideEntry) => (x.s <= now && now < x.e ? 0 : Math.min(Math.abs(x.s - now), Math.abs(x.e - now)));
  return (that.length ? that : found).slice().sort((a, b) => off(a) - off(b))[0];
}

const hhmm = (ms: number, g: Aqua): string => { const d = new Date(ms); return safe(() => g.U?.hhmm?.(d)) || d.toTimeString().slice(0, 5); };

/** Fill episode, progress, time left and "Next" the way AquaPlay fills its own panel. */
export function enrich(p: Programme, g: Aqua, now = Date.now()): Programme {
  safe(() => {
    if (p.where === 'film') return;
    const ch = p.channel && g.Channels?.channels ? g.Channels.channels().filter((c) => c.name === p.channel)[0] : null;
    if (!ch || !g.EPG || (g.EPG.hasData && !g.EPG.hasData())) return;
    const at = p.where === 'guide' ? sameProgramme((g.EPG.list?.(ch) || []).filter((x) => cleanTitle(x.t) === p.title && (!p.time || p.time.indexOf(hhmm(x.s, g)) >= 0)), p.time, now) : g.EPG.nowNext?.(ch, now)?.now;
    if (!at) return;
    if (!p.desc && at.d) p.desc = at.d;
    p.time = p.time || [safe(() => g.U?.dateLabel?.(new Date(at.s), 'short')), safe(() => g.U?.timeSpan?.(at.s, at.e)) || `${hhmm(at.s, g)}\u2013${hhmm(at.e, g)}`].filter(Boolean).join(' · ');
    p.ep = safe(() => g.EPG?.episode?.(at, true)) || undefined;
    if (at.s <= now && now < at.e) {
      p.progress = Math.max(0, Math.min(100, ((now - at.s) / Math.max(1, at.e - at.s)) * 100));
      const m = Math.max(1, Math.ceil((at.e - now) / 6e4)), h = Math.floor(m / 60), r = m % 60;
      p.left = h ? (r ? say(g, '{h}h {m}m left', { h, m: r }) : say(g, '{h}h left', { h })) : say(g, '{n} min left', { n: m });
    }
    const next = g.EPG.nowNext?.(ch, at.e + 1)?.now;
    if (next && next.s >= at.e - 6e4) p.next = `${say(g, 'Next')}   ${hhmm(next.s, g)}   ${cleanTitle(next.t)}`;
  });
  return p;
}
