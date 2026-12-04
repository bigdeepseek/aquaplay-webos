// Magic Remote pointer for AquaPlay's TV mode, which is keys-only. A click on an item steers
// AquaPlay's own focus to it with arrow keys (what the viewer would press), then presses OK;
// the wheel becomes up/down. AquaPlay's navigation stays the single source of truth.

const KEY = { left: 37, up: 38, right: 39, down: 40, ok: 13 } as const;

// Things AquaPlay focuses with the remote, in all its views.
export const ITEM = '.ch-row, .epg-row, .home-tile, .vod-tile, .vod-cat, .vod-tab, .picker-row, .cg-chan, .cg-prog, .rp-day, .rp-prog, .chip, .focusable';

export interface Box { x: number; y: number; w: number; h: number }

/** The arrow that moves focus from `from` toward `to`, or null when they overlap (already there). */
export function stepToward(from: Box, to: Box): keyof typeof KEY | null {
  const fx = from.x + from.w / 2, fy = from.y + from.h / 2, tx = to.x + to.w / 2, ty = to.y + to.h / 2;
  const dx = tx - fx, dy = ty - fy;
  const overlapX = Math.abs(dx) < Math.max(from.w, to.w) / 2, overlapY = Math.abs(dy) < Math.max(from.h, to.h) / 2;
  if (overlapX && overlapY) return null;
  if (!overlapY && (overlapX || Math.abs(dy) >= Math.abs(dx))) return dy > 0 ? 'down' : 'up';
  return dx > 0 ? 'right' : 'left';
}

const box = (e: Element): Box => { const r = e.getBoundingClientRect(); return { x: r.left, y: r.top, w: r.width, h: r.height }; };
const label = (e: Element | null) => (e && e.textContent ? e.textContent.replace(/\s+/g, ' ').trim().slice(0, 80) : '');
const visible = (e: Element) => { const r = e.getBoundingClientRect(); return r.width > 0 && r.height > 0 && !!(e as HTMLElement).offsetParent; };

export function installPointer(win: Window, owned: () => boolean): void {
  const doc = win.document;
  const press = (code: number) => {
    for (const type of ['keydown', 'keyup']) {
      const ev = new KeyboardEvent(type, { bubbles: true, cancelable: true });
      Object.defineProperty(ev, 'keyCode', { get: () => code });
      Object.defineProperty(ev, 'which', { get: () => code });
      (doc.activeElement || doc.body).dispatchEvent(ev);
    }
  };
  const focusedNear = (target: Element): Element | null => {
    // The focused item of the same kind (same list), else any focused item.
    const kind = target.className.split(/\s+/)[0];
    const same = Array.prototype.filter.call(doc.querySelectorAll('.' + kind + '.focused'), visible) as Element[];
    return same[0] || (Array.prototype.filter.call(doc.querySelectorAll('.focused'), visible) as Element[])[0] || null;
  };
  let busy = false;
  async function steer(target: Element): Promise<void> {
    busy = true;
    const want = label(target), kind = target.className.split(/\s+/)[0];
    try {
      for (let i = 0; i < 80; i++) {
        const f = focusedNear(target);
        if (f && (f === target || label(f) === want)) { press(KEY.ok); return; }
        // The list may have scrolled: find the clicked item again by its text.
        const now = (Array.prototype.filter.call(doc.querySelectorAll('.' + kind), (e: Element) => visible(e) && label(e) === want) as Element[])[0] || target;
        if (!f) { press(KEY.ok); return; }
        const dir = stepToward(box(f), box(now));
        if (!dir) { press(KEY.ok); return; }
        press(KEY[dir]);
        await new Promise((r) => setTimeout(r, 25));
      }
    } finally { busy = false; }
  }

  doc.addEventListener('click', (e: MouseEvent) => {
    if (owned() || busy) return;                       // the info card handles its own pointer
    const t = e.target instanceof Element ? e.target.closest(ITEM) : null;
    if (!t || !visible(t)) return;
    e.preventDefault(); e.stopPropagation();
    void steer(t);
  }, true);

  let last = 0;
  win.addEventListener('wheel', (e: WheelEvent) => {
    if (owned()) return;
    const now = Date.now();
    if (now - last < 90 || !e.deltaY) return;
    last = now;
    press(e.deltaY > 0 ? KEY.down : KEY.up);
  }, { passive: true });
}
