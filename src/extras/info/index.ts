// Info lookup: wherever AquaPlay shows a programme (surfaces.ts), the remote's
// Info key opens a card with the programme's poster, plot, cast and rating, in
// AquaPlay's interface language. Everywhere else Info stays AquaPlay's.
import { KEPT, safe, say, type AquaWindow } from '../../aquaplay.ts';
import { isBack, KEY, swallow } from '../../bridge/keys.ts';
import { installCue } from './cue.ts';
import { onInfoHeld, onKey, onOk, type Action, type Step, type View } from './flow.ts';
import { adds, details, dropStaleCaches, findCandidates, type Ranked } from './lookup.ts';
import { loadPicture } from './parts.ts';
import { InfoPopup } from './popup.ts';
import { currentProgramme, enrich, type Programme } from './programme.ts';
import { getJson } from './sources/fetch.ts';
import type { Details, Fetch } from './sources/source.ts';
import { visible } from './surfaces.ts';
import { expandWords, inWords, keyHint } from './texts.ts';
import type { ParsedTitle } from './title.ts';

const BAR_MS = 60000; // an extended info bar closes by itself after this
const HOLD_MS = 600;  // a key held this long does AquaPlay's own job
const BAR_SCROLL = 198; // six lines of the info bar
const SCROLL = 210;   // AquaPlay scrolls its programme panel by this much

export function installInfoLookup(win: AquaWindow, get: Fetch = getJson): void {
  safe(() => dropStaleCaches(win.localStorage));
  const lang = () => (win.document.documentElement.lang || 'en').slice(0, 2).toLowerCase();
  let popup: InfoPopup | null = null;
  let state: { list: Ranked[]; index: number; parsed: ParsedTitle; fresh?: boolean } | null = null;
  let prog: Programme | null = null;
  let step: Step = 'small';
  let seq = 0;
  let cur: Details | null = null;
  let choosing = false;     // another match is being fetched; the card on screen stays until it is there
  let cut = false;          // the small panel (AquaPlay's own one in full screen) could not show the whole text
  const render = () => { if (popup && state && cur) popup.show(cur, state.parsed, state.index, state.list, step === 'detail'); };
  /** One panel, AquaPlay's own: small on the left (list/guide, preview stays visible) or right (full screen), big in the centre. */
  const guideAt = (s: 'small' | 'big', note = '', busy = false) => {
    if (!popup || !prog) return;
    step = s; seq++; choosing = false;
    if (s === 'small') { popup.guide(prog, prog.where === 'osd' || prog.where === 'panel' ? 'right' : 'left'); cut = popup.cut; return; }
    if (!popup.update) popup.guide(prog, 'center', cut);
    popup.update!(note, busy);
  };
  /** The search ended without a card. */
  const noCard = (note: string) => { if (popup) guideAt('big', popup.t(note)); };
  const UNREACHABLE = 'Could not reach the lookup service';

  const locked = () => !!safe(() => {
    const ch = win.Channels?.playingChannel?.(), profile = win.Store?.activeProfile?.();
    return ch && profile && win.Store?.needsPin?.(profile.id, ch);
  });

  /** Another match: the card stays as it is until the next one is complete, or for good when it cannot be fetched. */
  async function showAt(i: number): Promise<void> {
    if (!state || !popup) return;
    const s = state, my = ++seq, index = (i + s.list.length) % s.list.length;
    choosing = true;
    popup.choose?.(index, popup.t('Looking it up'), true);
    const d = await details(get, s.list[index], lang(), s.parsed.query, s.fresh).catch(() => null);
    if (my !== seq || !popup) return;
    choosing = false;
    if (d) { s.index = index; cur = d; render(); }
    else popup.choose?.(s.index, popup.t(UNREACHABLE), false);
  }

  /** First Info: the guide's own text, small. In full screen AquaPlay's own panel is that step, so we start big. */
  function open(p: Programme): void {
    prog = p;
    popup = new InfoPopup((s, v) => say(win, s, v), lang(), () => { if (popup) act(onOk(view())); });
    const own = win.document.getElementById('pi-desc');
    cut = p.where === 'panel' && !!own && own.scrollHeight > own.clientHeight + 2;
    guideAt(p.where === 'panel' ? 'big' : 'small');
  }

  /** The databases (poster, plot, alternatives). */
  async function lookup(fresh = false): Promise<void> {
    if (!popup || !prog) return;
    if (state && cur) { step = 'card'; render(); return; }
    guideAt('big', popup.t('Looking it up'), true);   // first: it advances seq
    step = 'card';
    const p = prog, my = ++seq;
    try {
      const found = await findCandidates(get, p.title, lang(), p.desc, fresh, (t) => { if (my === seq) popup?.trying?.(t); });
      if (my !== seq || !popup || !popup.open) return;
      const parsed = found.parsed;
      const similarMode = !found.list.length;          // nothing confident: near-identical names for the viewer to judge
      const list = similarMode ? found.similar : found.list;
      // Quality gate: the first confident match that adds something (a picture or a real description) leads;
      // up to 3 are tried, thin ones are dropped. If none adds anything, the guide text stays.
      let lead = -1, card: Details | null = null;
      const keep: Ranked[] = [];
      for (let i = 0; i < list.length; i++) {
        if (lead < 0 && i < 3 && (list[i].sure || similarMode)) {
          const d = await details(get, list[i], lang(), parsed.query, fresh).catch(() => null);
          if (my !== seq || !popup || !popup.open) return;
          // Only check the picture when there is no real description to stand on.
          if (!d || !adds(d, adds(d, false) || !!(d.poster && await loadPicture(d.poster, 4000)))) continue;
          if (my !== seq || !popup || !popup.open) return;
          lead = keep.length; card = d;
        }
        keep.push(list[i]);
      }
      if (lead < 0) { noCard('Not found in film databases'); return; }
      if (lead > 0) keep.unshift(keep.splice(lead, 1)[0]);
      state = { list: keep, index: 0, parsed, fresh };
      cur = card;
      render();
    } catch {
      if (my === seq) noCard(UNREACHABLE);
    }
  }

  const view = (): View => ({ step, full: prog?.where === 'panel', button: popup?.button || '', loaded: !!cur && !choosing, many: !!state && state.list.length > 1 });
  /** Carries out what flow.ts decided. */
  function act(a: Action): void {
    if (a === 'close' || a === 'pass') close();
    else if (a === 'small' || a === 'big') guideAt(a);
    else if (a === 'card' || a === 'detail') { step = a; render(); }
    else if (a === 'search') void lookup();
    else if (a === 'refresh') { state = null; cur = null; void lookup(true); }   // look again, past the cache
    else if (a === 'previous' || a === 'next') void showAt(state!.index + (a === 'next' ? 1 : -1));
    else if (a === 'up' || a === 'down') popup?.scroll(a === 'down' ? SCROLL : -SCROLL);
  }

  function close(): void { cut = choosing = false; seq++; if (popup) popup.close(); popup = null; state = null; prog = null; cur = null; step = 'small'; }

  /** One of AquaPlay's menus or questions is open over the list or guide. */
  const covered = () => visible(win.document.getElementById('ctxmenu')) || safe(() => win.Keys?.nothingOver?.()) === false;
  /** What Info would open now; null when it stays AquaPlay's key. */
  const readable = () => {
    if (safe(() => win.localStorage.getItem(KEPT.infoOn)) === '0' || locked()) return null;
    const p = currentProgramme(win.document);
    return p && p.where !== 'osd' && p.where !== 'panel' && covered() ? null : p;
  };
  function begin(p: Programme): void {
    if (p.where !== 'film') p.channel = p.channel || safe(() => win.Channels?.playingChannel?.()?.name);
    open(enrich(p, win));
  }
  // Live in full screen, a cut info bar first extends in place: OK or Info does it, then Info goes on to the panels.
  let bar: Programme | null = null, barTimer = 0;
  let browsing = false;     // up/down is showing other channels in the bar, and OK switches to one
  let held = 0;             // a key is down and not yet a press or a hold
  let tap = () => {};       // what it does as a press
  let eaten = 0;            // a key we took: its repeats and release are ours too
  const live = () => !!safe(() => win.Channels?.isFullscreen?.() && win.Channels.playingChannel?.() && win.Keys?.nothingOver?.() !== false);
  /** OK has another job in catch-up, while seeking or browsing, and on AquaPlay's own focused buttons. */
  const okFree = () => live() && !browsing && !win.document.querySelector('#osd.with-pause,#osd.seeking,#osd.webos-open,#osd-over.focused,#osd-back.focused,#stall-warn.focused');
  const cue = installCue(win, (id, cut, open) => {
    const hint = (key: string, does: string) => keyHint(lang(), (s) => say(win, s), key, does);
    if (open) return [cut && '▲▼', hint('Info', 'Programme description'), hint('OK', 'Close')].filter(Boolean).join('   ·   ');
    return `${id === 'osd-desc' && cut && okFree() ? 'OK | ' : ''}${inWords(lang(), (s) => say(win, s), 'Info')}: ${expandWords(lang())[0]}`;
  }, () => bar ? bar.desc : (readable() || { desc: null }).desc,
    (id) => { const p = popup && popup.open ? null : bar || readable(); if (bar) shrink(true); else if (p) { if (id === 'osd-desc' && !bar && cue.cut() && live()) extend(p); else { shrink(); begin(p); } } });
  function stay(): void { win.clearTimeout(barTimer); barTimer = win.setTimeout(() => shrink(true), BAR_MS); }
  function extend(p: Programme): void { bar = p; cue.extend(true); stay(); }
  function shrink(hide = false): void {
    if (!bar) return;
    bar = null; win.clearTimeout(barTimer); cue.extend(false);
    if (hide) safe(() => win.Channels?._hideOsd?.());
  }
  const take = (e: KeyboardEvent) => { eaten = e.keyCode; swallow(e); };
  const forget = () => { win.clearTimeout(held); held = 0; };
  /** Decides on release: `press`, or `hold` when the key stays down. Without a `hold` a long press is a press. */
  function pressOrHold(e: KeyboardEvent, press: () => void, hold?: () => void): void {
    take(e); tap = press;
    held = win.setTimeout(() => { held = 0; safe(() => hold?.()); }, hold ? HOLD_MS : 1e6);
  }

  win.addEventListener('keydown', (e: KeyboardEvent) => {
    const k = e.keyCode;
    if (e.repeat && k === eaten) { take(e); return; }     // one press, one step
    eaten = 0; forget();
    if (popup && popup.open) {
      const again = k === KEY.info && onInfoHeld(view());
      if (again) { pressOrHold(e, () => act(onKey(k, view())), () => act(again)); return; }
      const a = onKey(k, view());
      if (a !== 'pass') { if (k === KEY.info || k === KEY.ok) take(e); else swallow(e); }
      act(a);
      return;
    }
    if (bar) {
      const p = bar, closes = isBack(k);
      if ((k === KEY.up || k === KEY.down) && cue.scroll(k === KEY.up ? -BAR_SCROLL : BAR_SCROLL)) { swallow(e); stay(); return; }
      if (k === KEY.ok) { take(e); shrink(true); return; }      // as AquaPlay's own: the last OK closes the bar
      shrink();
      if (closes) { take(e); safe(() => win.Keys?.act?.('info')); }      // the small bar again, which its own timer may have hidden
      else if (k === KEY.info) { take(e); begin(p); }
      return;                                      // any other key does its usual job
    }
    if (k === KEY.up || k === KEY.down) { browsing = live() && !win.U?.zapOn?.(); return; }
    if (k !== KEY.info && k !== KEY.ok) { browsing = false; return; }
    if (k === KEY.ok) {
      if (cue.cut() && okFree() && readable()) {
        const set = safe(() => win.Store?.settings?.().dpad?.okHold);
        pressOrHold(e, () => { const p = popup && popup.open ? null : readable(); if (p && cue.cut()) extend(p); }, set && set !== 'none' ? () => win.Keys?.holdOk?.() : undefined);
      }
      browsing = false;
      return;
    }
    const p = readable();
    browsing = false;
    if (!p) return;
    if (p.where !== 'osd' && p.where !== 'panel') { pressOrHold(e, () => begin(p), () => win.Keys?.act?.('info')); return; }   // held: AquaPlay's Info, the guide
    take(e);
    if (p.where === 'osd' && cue.cut() && live()) extend(p); else begin(p);
  }, true);
  win.addEventListener('keyup', (e: KeyboardEvent) => {
    if (e.keyCode !== eaten) return;
    take(e); eaten = 0;
    if (!held) return;
    forget(); tap();
  }, true);
  win.addEventListener('keyup', (e: KeyboardEvent) => { if (popup && popup.open) swallow(e); }, true);
}
