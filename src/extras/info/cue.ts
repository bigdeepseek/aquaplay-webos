// AquaPlay's descriptions end in "..." when they are cut, and many guides send text already
// shortened, ending in dots too. Neither says what happened or how to read the rest. Here the dots
// are never shown, and where text is hidden a label names the key that opens it, in every view of surfaces.ts.
// The full-screen info bar can also be extended in place, over the picture.
import { whenReady } from '../../aquaplay.ts';
import { atEnd, BAR_LAYER, Glide, overflows, SCROLLBAR, showBar } from './scroll.ts';
import { shortened } from './texts.ts';
import { currentSurface, SURFACES, WATCHED, type Surface } from './surfaces.ts';

const LABEL_ROOM = 11;   // px kept free at the foot of a floating box, where the label stands
const CSS = SCROLLBAR + `
#pm-desc,#osd-desc{text-overflow:clip!important}
#osd-desc:not(:empty),html.desc-two #preview.with-desc #pm-desc,#vf-plot,#sr-plot{display:block!important}
#osd.webos-open.hidden{display:block!important}
#osd.webos-open #osd-desc{max-height:calc(396px * var(--zr,1))}
#epg-desc{padding-bottom:0!important;border-bottom:var(--label-room,${LABEL_ROOM}px) solid transparent!important}
.webos-glide::after{content:'';display:block;height:var(--cut-line)}
#stage:has(#webos-info) .webos-cue{visibility:hidden}
.webos-dots{display:none}
.webos-cut{
-webkit-mask:${BAR_LAYER},linear-gradient(#000,#000) top/100% calc(100% - var(--cut-line)) no-repeat,linear-gradient(var(--cut-to),#000 calc(100% - var(--cut-room) - 5em),transparent calc(100% - var(--cut-room))) bottom/100% var(--cut-line) no-repeat;
mask:${BAR_LAYER},linear-gradient(#000,#000) top/100% calc(100% - var(--cut-line)) no-repeat,linear-gradient(var(--cut-to),#000 calc(100% - var(--cut-room) - 5em),transparent calc(100% - var(--cut-room))) bottom/100% var(--cut-line) no-repeat}
.webos-cue.below{position:static;align-self:flex-start;display:table;margin-top:10px;line-height:1.6}
.webos-cue{position:absolute;z-index:3;box-sizing:border-box;padding:0 12px;border-radius:8px;border:1px solid var(--accent,#4c8dff);background:var(--accent-soft,rgba(76,141,255,.19));color:var(--text,#e8ecf3);font-size:calc(19px * var(--zr,1));font-weight:600;white-space:nowrap;cursor:pointer}
`;

/** `readable` gives the description Info would open right now, or null when Info has nothing to show. */
export function installCue(win: Window, label: (id: string, cut: boolean, open: boolean) => string, readable: () => string | null, open: (id: string) => void): { cut: () => boolean; extend: (on: boolean) => void; scroll: (dy: number) => boolean } {
  const doc = win.document;
  const cues: Record<string, HTMLElement> = {}, glides: Record<string, Glide> = {};
  /** The text in use moves by itself. `room`: the label stands on its last line, so an empty one follows the end. */
  const move = (s: Surface, d: HTMLElement, on: boolean, room = false) => {
    if (s.moves) return;
    d.classList.toggle('webos-glide', on && room);
    (glides[s.desc] || (glides[s.desc] = new Glide(d))).run(on ? d.textContent : null);
  };
  /** A floating box keeps clear of AquaPlay's hint in the lower corner, as the rows beside it do. */
  const besideHint = (d: HTMLElement) => {
    d.style.marginRight = '';
    d.style.removeProperty('--label-room');
    const hint = doc.getElementById('corner-hint'), a = d.getBoundingClientRect(), b = hint && hint.getBoundingClientRect();
    if (!b || !b.width || a.bottom <= b.top || a.top >= b.bottom || a.right <= b.left) return;
    const height = d.offsetHeight;
    d.style.marginRight = (a.right - b.left) * d.offsetWidth / a.width + 16 + 'px';
    if (d.offsetHeight > height) d.style.marginRight = '';      // it would grow off the screen
  };

  /** Hide the dots a guide sent, leaving AquaPlay's text itself as it is (it compares it to know what changed). */
  const hideDots = (d: HTMLElement): void => {
    if (d.querySelector('.webos-dots')) return;
    const last = d.lastChild, whole = last && last.nodeType === 3 ? shortened((last as Text).data) : null;
    if (!whole) return;
    const dots = doc.createElement('span');
    dots.className = 'webos-dots';
    dots.appendChild((last as Text).splitText(whole.length));
    d.appendChild(dots);
  };
  const fade = (d: HTMLElement, height: number, room: number, rtl: boolean) => {
    d.style.setProperty('--cut-line', height + 'px');
    d.style.setProperty('--cut-to', rtl ? '270deg' : '90deg');
    d.style.setProperty('--cut-room', room + 'px');
    d.classList.add('webos-cut');
  };

  const update = (s: Surface) => {
    const id = s.desc, d = doc.getElementById(id);
    if (!d || !d.parentNode) return;
    let cue = cues[id];
    if (!cue) {
      cue = cues[id] = doc.createElement('span');
      cue.onclick = () => open(id);
      d.parentNode.insertBefore(cue, d.nextSibling);
    }
    cue.className = 'webos-cue';
    cue.style.cssText = 'display:none';
    if (d.classList.contains('webos-cut')) d.classList.remove('webos-cut');   // writing a class we watch, even unchanged, would call us again without end
    if (s.label === 'under') d.style.flex = d.style.maxHeight = '';
    if (!d.offsetParent || !d.textContent) { move(s, d, false); return; }
    if (s.label === 'edge') besideHint(d);
    hideDots(d);
    const extended = id === 'osd-desc' && !!doc.querySelector('#osd.webos-open');
    const cs = win.getComputedStyle(d), line = parseFloat(cs.lineHeight) || 30, rtl = cs.direction === 'rtl';
    // A box that shows whole lines can still measure a few pixels short, so half a line counts as cut.
    const cut = d.scrollHeight - (d.classList.contains('webos-glide') ? line : 0) > d.clientHeight + line / 2 || d.scrollWidth > d.clientWidth + 2;
    if (id === 'osd-desc') showBar(d, extended && cut);
    if (!cut && !extended) { move(s, d, false); return; }
    const named = (extended || currentSurface(doc) === s) && readable() === d.textContent.trim();   // the same text can stand in two places: only the one in use is labelled
    move(s, d, cut && named && (extended || id !== 'osd-desc') && !doc.getElementById('webos-info'), s.label === 'line' && !extended);
    if (named) { cue.textContent = label(id, cut, extended); cue.style.display = ''; }
    const pad = parseFloat(cs.paddingBottom) || 0;
    if (s.label === 'edge') {
      if (!named) return;
      const box = d.offsetParent as HTMLElement;
      cue.style.top = Math.min(d.offsetTop + d.offsetHeight - cue.offsetHeight / 2, box.clientHeight - cue.offsetHeight) + 'px';
      d.style.setProperty('--label-room', Math.max(LABEL_ROOM, d.offsetTop + d.offsetHeight - cue.offsetTop) + 'px');   // the text ends above the label
      cue.style.left = (rtl ? d.offsetLeft + 16 : d.offsetLeft + d.offsetWidth - cue.offsetWidth - 16) + 'px';
    } else if (s.label === 'under' || extended) {
      // Fades until the end is reached; AquaPlay's own guides scroll by themselves, so nothing fades there.
      if (extended && cut && !atEnd(d)) fade(d, line, 0, rtl);
      if (!named) return;
      cue.className += ' below';
      if (id === 'gg-desc') { if (d.scrollHeight > d.clientHeight - line) d.style.maxHeight = Math.max(line, d.clientHeight - line) + 'px'; }   // fixed-height header: the label takes the last line's place
      else if (s.label === 'under') d.style.flex = '0 1 auto';
    } else {
      if (named) cue.style.height = cue.style.lineHeight = line - 2 + 'px';
      fade(d, line + pad, named ? cue.offsetWidth + 12 : 0, rtl);
      if (!named) return;
      cue.style.top = d.offsetTop + d.offsetHeight - pad - line + 1 + 'px';
      cue.style.left = (rtl ? d.offsetLeft : d.offsetLeft + d.offsetWidth - cue.offsetWidth) + 'px';
    }
  };
  const bar = SURFACES.filter((s) => s.desc === 'osd-desc')[0];

  const all = () => SURFACES.forEach(update);
  let timer = 0;
  const soon = () => { win.clearTimeout(timer); timer = win.setTimeout(all, 150); };
  const start = () => {
    const st = doc.createElement('style'); st.textContent = CSS; doc.head.appendChild(st);
    const seen = new MutationObserver(all);   // runs before the next frame, so the cut text is never seen bare
    for (const id of SURFACES.map((s) => s.desc).concat('osd-quality')) { const d = doc.getElementById(id); if (d) seen.observe(d, { childList: true, characterData: true, subtree: true }); }
    for (const id of WATCHED) { const e = doc.getElementById(id); if (e) seen.observe(e, { attributes: true, attributeFilter: ['class'] }); }
    const stage = doc.getElementById('stage'); if (stage) seen.observe(stage, { childList: true });      // our box opens and closes there
    const text = doc.getElementById(bar.desc); if (text) text.addEventListener('scroll', () => update(bar));
    win.addEventListener('keyup', soon, true);   // moving between list and guide changes what Info opens
    all();
  };
  whenReady(win, start);
  return {
    cut: () => { const d = doc.getElementById('osd-desc'); return !!d && !!d.offsetParent && d.classList.contains('webos-cut'); },
    extend: (on) => { const o = doc.getElementById('osd'), d = doc.getElementById('osd-desc'); if (o) o.classList.toggle('webos-open', on); if (d) d.scrollTop = 0; },
    /** Scroll the extended bar; false when it shows everything. */
    scroll: (dy) => {
      const d = doc.getElementById('osd-desc');
      if (!d || !overflows(d)) return false;
      d.scrollTop += dy; update(bar);
      return true;
    },
  };
}
