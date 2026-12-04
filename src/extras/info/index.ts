// Info lookup: in the guide panel or with the full-screen OSD up, the remote's
// Info key opens a card with the programme's poster, plot, cast and rating, in
// AquaPlay's interface language. Everywhere else Info stays AquaPlay's.
import { adds, details, dropStaleCaches, findCandidates, type Ranked } from './lookup.ts';
import { InfoPopup, type GuideView } from './popup.ts';
import type { ParsedTitle } from './title.ts';
import type { Fetch } from './sources.ts';

const SCROLL = 210;   // AquaPlay scrolls its programme panel by this much
const RED = 403, INFO = 457, BACK = 461, TIZEN_BACK = 10009, OK = 13, LEFT = 37, RIGHT = 39, UP = 38, DOWN = 40, ESC = 27;

interface EpgProg { s: number; e: number; t: string; d?: string }
interface AquaGlobals {
  T?: (s: string, v?: Record<string, string | number>) => string;
  Channels?: { playingChannel?: () => { name?: string } | null; channels?: () => { name?: string }[] };
  EPG?: { hasData?: () => boolean; nowNext?: (ch: unknown, at: number) => { now?: EpgProg } | null; list?: (ch: unknown) => EpgProg[]; episode?: (p: EpgProg, long?: boolean) => string };
  U?: { hhmm?: (d: Date) => string; timeSpan?: (s: number, e: number) => string; dateLabel?: (d: Date, style: string) => string };
  Store?: { activeProfile?: () => { id: string } | null; needsPin?: (profile: string, ch: unknown) => boolean };
}

const visible = (e: Element | null): e is HTMLElement => !!e && !!(e as HTMLElement).offsetParent && !e.classList.contains('hidden');

// Guide fillers that are not a programme: nothing to look up, Info stays AquaPlay's.
export const PLACEHOLDER = /^[\s\-–—.…]*$|^\s*(no (information|info|data|programme|program|epg|title)|not available|n\/?a|tba|tbd|keine (daten|informationen|angaben)|sin (datos|información)|aucune information|pas de programme|brak (danych|informacji)|nessuna informazione|bilgi yok|нет данных|нет программы|нет информации|программа (не указана|отсутствует)|без названия)\s*\.?\s*$/i;

/** The programme the viewer is looking at, from whichever AquaPlay surface is showing. */
export interface Programme extends GuideView { where?: 'guide' | 'panel' | 'osd' | 'list' }

/** Provider marks like "⋗" lead some guide titles; LG's font draws them as boxes. */
export const cleanTitle = (s: string) => s.replace(/^[^\p{L}\p{N}«"(]+/u, '').trim();

export function currentProgramme(doc: Document): Programme | null {
  const text = (id: string) => { const e = doc.getElementById(id); return e && e.textContent ? e.textContent.trim() : ''; };
  const sel = (q: string) => { const e = doc.querySelector(q); return e && e.textContent ? e.textContent.trim() : ''; };
  // In full screen the list and guide stay in the page (transparent), so only full-screen surfaces count there.
  const stage = doc.getElementById('stage');
  const full = !!stage && stage.classList.contains('playing-full');
  let p: Programme | null = null;
  if (full) {
    if (visible(doc.getElementById('prog-info'))) p = { title: text('pi-title'), desc: text('pi-desc'), where: 'panel' };
    else if (visible(doc.getElementById('osd'))) p = { title: text('osd-name'), desc: text('osd-desc'), where: 'osd' };
  }
  else if (visible(doc.querySelector('#epg-panel.active .epg-row.focused .epg-title')))           // guide beside the list
    p = { title: sel('#epg-panel.active .epg-row.focused .epg-title'), desc: text('epg-desc') || text('pm-desc'), time: sel('#epg-panel.active .epg-row.focused .epg-time'), channel: text('pm-name'), where: 'guide' };
  else if (visible(doc.querySelector('#channel-list .ch-row.focused .ch-what')))             // channel list
    p = { title: sel('#channel-list .ch-row.focused .ch-what'), desc: text('pm-desc'), time: text('pm-now') || sel('#channel-list .ch-row.focused .ch-at'), channel: sel('#channel-list .ch-row.focused .ch-name'), where: 'list' };
  if (!p) return null;
  const logo = doc.querySelector(p.where === 'list' ? '#channel-list .ch-row.focused .ch-logo' : '#pm-logo') as HTMLElement | null;
  if (logo && logo.style.backgroundImage) p.logo = logo.style.backgroundImage;
  p.title = cleanTitle(p.title);
  return p.title && !PLACEHOLDER.test(p.title) ? p : null;
}

/** Fill episode, progress, time left and "Next" the way AquaPlay fills its own panel. */
export function enrich(p: Programme, g: AquaGlobals, now = Date.now()): Programme {
  try {
    const ch = p.channel && g.Channels?.channels ? (g.Channels.channels() || []).filter((c) => c.name === p.channel)[0] : null;
    if (!ch || !g.EPG || (g.EPG.hasData && !g.EPG.hasData())) return p;
    const at = p.where === 'guide' ? (g.EPG.list?.(ch) || []).filter((x) => cleanTitle(x.t) === p.title && (!p.time || p.time.indexOf(hhmm(x.s, g)) >= 0))[0] : g.EPG.nowNext?.(ch, now)?.now;
    if (!at) return p;
    if (!p.desc && at.d) p.desc = at.d;
    if (!p.time) {
      try { p.time = [g.U?.dateLabel?.(new Date(at.s), 'short'), g.U?.timeSpan ? g.U.timeSpan(at.s, at.e) : hhmm(at.s, g) + '–' + hhmm(at.e, g)].filter(Boolean).join(' · '); }
      catch { p.time = hhmm(at.s, g) + '–' + hhmm(at.e, g); }
    }
    try { const ep = g.EPG.episode?.(at, true); if (ep) p.ep = ep; } catch { /* optional */ }
    if (at.s <= now && now < at.e) {
      p.progress = Math.max(0, Math.min(100, ((now - at.s) / Math.max(1, at.e - at.s)) * 100));
      const m = Math.max(1, Math.ceil((at.e - now) / 6e4)), h = Math.floor(m / 60), r = m % 60;
      p.left = h ? (r ? tr(g, '{h}h {m}m left', { h, m: r }) : tr(g, '{h}h left', { h })) : tr(g, '{n} min left', { n: m });
    }
    const next = g.EPG.nowNext?.(ch, at.e + 1)?.now;
    if (next && next.s >= at.e - 6e4) p.next = `${tr(g, 'Next')}   ${hhmm(next.s, g)}   ${cleanTitle(next.t)}`;
  } catch { /* AquaPlay's guide is optional here */ }
  return p;
}
const hhmm = (ms: number, g: AquaGlobals) => { try { if (g.U?.hhmm) return g.U.hhmm(new Date(ms)); } catch { /* fall through */ } const d = new Date(ms); return ('0' + d.getHours()).slice(-2) + ':' + ('0' + d.getMinutes()).slice(-2); };
function tr(g: AquaGlobals, s: string, v?: Record<string, string | number>): string {
  let out = s;
  try { if (g.T) out = g.T(s, v); } catch { /* not ready */ }
  if (v) for (const k in v) out = out.replace('{' + k + '}', String(v[k]));
  return out;
}

/** Does the picture actually load? Cinemeta gives every title an image address, even when none exists. */
export function pictureLoads(url: string | undefined, ms = 4000): Promise<boolean> {
  if (!url) return Promise.resolve(false);
  return new Promise((resolve) => {
    const img = new Image();
    const t = setTimeout(() => { img.onload = img.onerror = null; resolve(false); }, ms);
    img.onload = () => { clearTimeout(t); resolve(img.naturalWidth > 1); };
    img.onerror = () => { clearTimeout(t); resolve(false); };
    img.src = url;
  });
}

declare const __AQUAPLAY_VERSION__: string;
// Wikimedia asks API clients to identify themselves; browsers use Api-User-Agent.
const WIKIMEDIA = /^https:\/\/[a-z.]*wiki(data|pedia)\.org\//;
const once = (url: string) => new Promise<unknown>((resolve, reject) => {
  const x = new XMLHttpRequest();
  x.open('GET', url, true);
  x.timeout = 12000;
  if (WIKIMEDIA.test(url)) x.setRequestHeader('Api-User-Agent', `AquaPlay-webOS/${__AQUAPLAY_VERSION__} (IPTV player info lookup)`);
  x.onload = () => { try { x.status >= 200 && x.status < 300 ? resolve(JSON.parse(x.responseText)) : reject(Object.assign(new Error('HTTP ' + x.status), { status: x.status })); } catch (e) { reject(e); } };
  x.onerror = x.ontimeout = () => reject(new Error('network'));
  x.send();
});
const getJson: Fetch = (url) => once(url).catch((e: { status?: number }) =>
  e && e.status === 429 ? new Promise((r) => setTimeout(r, 1500)).then(() => once(url)) : Promise.reject(e));

export function installInfoLookup(win: Window, get: Fetch = getJson): void {
  try { dropStaleCaches(win.localStorage); } catch { /* storage unavailable: nothing to clean */ }
  const g = win as unknown as AquaGlobals;
  const lang = () => (win.document.documentElement.lang || 'en').slice(0, 2).toLowerCase();
  const tr = (s: string, v?: Record<string, string | number>) => {
    let out = s;
    try { if (g.T) out = g.T(s, v); } catch { /* AquaPlay not ready */ }
    if (v) for (const k in v) out = out.replace('{' + k + '}', String(v[k]));
    return out;
  };
  let popup: InfoPopup | null = null;
  let state: { list: Ranked[]; index: number; parsed: ParsedTitle; seq: number; fresh?: boolean } | null = null;
  let prog: Programme | null = null;
  // The Info loop: small guide text, then big, then lookup, then small again; OK on a lookup opens its detail.
  let step: 'small' | 'big' | 'lookup' | 'detail' = 'small';
  let seq = 0;
  let cur: import('./sources.ts').Details | null = null;
  let completing = false;   // the quick card is up, the localized one is still coming
  const render = () => {
    if (!popup || !state || !cur || (step !== 'lookup' && step !== 'detail')) return;
    popup.show(cur, state.parsed, state.index, state.list, step, completing);
  };
  const guideAt = (s: 'small' | 'big', note?: string, busy = false) => {
    if (!popup || !prog) return;
    step = s; seq++;
    // One panel, AquaPlay's own: small on the left (list/guide, preview stays visible) or right (full screen), big in the centre.
    if (s === 'big') popup.guide(prog, note, 'center', `${popup.t('Info: search databases')}   ·   ${note && !busy ? popup.t('Red: refresh') + '   ·   ' : ''}${popup.t('Back: smaller')}   ·   ${popup.t('OK: close')}`, busy);
    else popup.guide(prog, note, prog.where === 'list' || prog.where === 'guide' ? 'left' : 'right');
  };

  const locked = () => {
    try {
      const ch = g.Channels?.playingChannel?.();
      const p = g.Store?.activeProfile?.();
      return !!(ch && p && g.Store?.needsPin?.(p.id, ch));
    } catch { return false; }
  };

  async function showAt(i: number): Promise<void> {
    if (!state || !popup) return;
    const s = state, my = ++seq;
    s.index = (i + s.list.length) % s.list.length;
    completing = false;
    try {
      const d = await details(get, s.list[s.index], lang(), (fast) => { if (my === seq && popup && popup.open) { cur = fast; completing = true; render(); } }, s.parsed.query, s.fresh);
      if (my === seq && popup.open) { cur = d; completing = false; render(); }
    } catch {
      if (my === seq && popup.open) popup.message(popup.t('Could not reach the lookup service'));
    }
  }

  /** First Info: the guide's own text, small. In full screen AquaPlay's own panel is that step, so we start big. */
  function open(p: Programme): void {
    prog = p;
    popup = new InfoPopup(tr, lang());
    guideAt(p.where === 'panel' ? 'big' : 'small');
  }

  /** The databases (poster, plot, alternatives). */
  async function lookup(fresh = false): Promise<void> {
    if (!popup || !prog) return;
    step = 'lookup';
    if (state) { void showAt(state.index); return; }
    guideAt('big', popup.t('Looking it up…'), true);   // first: it advances seq
    step = 'lookup';
    const p = prog, my = ++seq;
    try {
      const found = await findCandidates(get, p.title, lang(), p.desc, fresh);
      if (my !== seq || !popup || !popup.open) return;
      const parsed = found.parsed;
      const similarMode = !found.list.length;          // nothing confident: near-identical names for the viewer to judge
      const list = similarMode ? found.similar : found.list;
      // Quality gate: the first confident match that adds something (a picture or a real description) leads;
      // up to 3 are tried, thin ones are dropped. If none adds anything, the guide text stays.
      let lead = -1;
      const keep: Ranked[] = [];
      for (let i = 0; i < list.length; i++) {
        if (lead < 0 && i < 3 && (list[i].sure || similarMode)) {
          const d = await details(get, list[i], lang(), undefined, undefined, fresh).catch(() => null);
          if (my !== seq || !popup || !popup.open) return;
          // Only check the picture when there is no real description to stand on.
          if (!d || !adds(d, adds(d, false) ? true : await pictureLoads(d.poster))) continue;
          if (my !== seq || !popup || !popup.open) return;
          lead = keep.length;
        }
        keep.push(list[i]);
      }
      if (lead < 0) { guideAt('big', popup.t('Not found in film databases')); return; }
      if (lead > 0) keep.unshift(keep.splice(lead, 1)[0]);
      state = { list: keep, index: 0, parsed, seq: my, fresh };
      await showAt(0);
    } catch {
      if (my === seq && popup && popup.open) guideAt('big', popup.t('Could not reach the lookup service'));
    }
  }

  function close(): void { seq++; if (popup) popup.close(); popup = null; state = null; prog = null; cur = null; step = 'small'; }

  win.addEventListener('keydown', (e: KeyboardEvent) => {
    const k = e.keyCode;
    if (popup && popup.open) {
      // The small panel behaves exactly like AquaPlay's own: ▲▼ scroll, OK/Back close,
      // any other key closes it and still does its job (CH+/- zaps at once).
      if (step === 'small' && [UP, DOWN, OK, BACK, TIZEN_BACK, ESC, INFO].indexOf(k) < 0) { close(); return; }
      // The bigger views own every key; AquaPlay sees none of them.
      e.preventDefault(); e.stopImmediatePropagation();
      const back = k === BACK || k === TIZEN_BACK || k === ESC;
      if (back) {                                  // one step back
        if (step === 'detail') { step = 'lookup'; render(); }
        else if (step === 'lookup') guideAt('big');
        else if (step === 'big' && prog && prog.where !== 'panel') guideAt('small');
        else close();
      }
      else if (k === INFO || k === OK) {
        if (step === 'lookup' && cur) { step = 'detail'; render(); }          // open the chosen poster
        else if (step === 'detail') guideAt('small');                          // continue the loop
        else if (k === OK) close();                                             // OK on guide text closes, as AquaPlay's panel does
        else if (step === 'small') guideAt('big');
        else void lookup();                                                     // big, then lookup
      }
      else if (k === RED && step !== 'small') { state = null; cur = null; void lookup(true); }   // look again, past the cache
      else if (k === LEFT && state && state.list.length > 1 && step === 'lookup') void showAt(state.index - 1);
      else if (k === RIGHT && state && state.list.length > 1 && step === 'lookup') void showAt(state.index + 1);
      else if (k === DOWN) popup.scroll(SCROLL);
      else if (k === UP) popup.scroll(-SCROLL);
      return;
    }
    if (k !== INFO || win.localStorage.getItem('webos.info.enabled') === '0') return;
    const p = currentProgramme(win.document);
    if (!p || locked()) return;
    e.preventDefault(); e.stopImmediatePropagation();
    try { const ch = g.Channels?.playingChannel?.(); if (!p.channel && ch && ch.name) p.channel = ch.name; } catch { /* optional */ }
    open(enrich(p, g));
  }, true);
  win.addEventListener('keyup', (e: KeyboardEvent) => { if (popup && popup.open) { e.preventDefault(); e.stopImmediatePropagation(); } }, true);
}
