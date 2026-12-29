// A text longer than its box: whether it fits, the bar beside it, and moving by itself. Every description uses
// this, in our own views and in AquaPlay's; the texts AquaPlay moves itself are marked in surfaces.ts.
import { safe, type AquaWindow } from '../../aquaplay.ts';

const BLANK = 8;   // px: less than this below the box is the empty room under a last line, not text
export const overflows = (box: HTMLElement): boolean => box.scrollHeight > box.clientHeight + BLANK;
export const atEnd = (box: HTMLElement): boolean => box.scrollTop + box.clientHeight >= box.scrollHeight - 2;

const BAR = 24;   // px, with the gap on both sides of the visible line
/** The bar beside a text that scrolls: how much there is and where one is. The browser's own, so a pointer can drag it. */
export const SCROLLBAR = `
.webos-bar{--bar-width:${BAR}px;overflow-y:auto!important}
.webos-bar::-webkit-scrollbar{width:${BAR}px}
.webos-bar::-webkit-scrollbar-track,.webos-bar::-webkit-scrollbar-thumb{border:solid transparent;border-width:0 7px;border-radius:12px;background:rgba(255,255,255,.16) padding-box}
.webos-bar::-webkit-scrollbar-thumb{min-height:40px;background-color:var(--accent,#3fd8ff)}
`;
/** The layer of a fading mask that leaves the bar as it is. */
export const BAR_LAYER = 'linear-gradient(#000,#000) var(--bar-side,right)/var(--bar-width,0) 100% no-repeat';
/** Shows the bar, or not; it stands where the lines end. */
export function showBar(box: HTMLElement, on: boolean): void {
  if (box.classList.contains('webos-bar') !== on) box.classList.toggle('webos-bar', on);
  if (on) box.style.setProperty('--bar-side', getComputedStyle(box).direction === 'rtl' ? 'left' : 'right');
}

/** How long a person needs to read this, in seconds: characters a second as for subtitles, by script. */
export function readingTime(text: string): number {
  const count = (re: RegExp) => (text.match(re) || []).length, han = count(/[\u3040-\u30ff\u3400-\u9fff]/g), hangul = count(/[\uac00-\ud7af]/g);
  return han / 6 + hangul / 10 + (text.length - han - hangul) / 15;
}
const WAIT = [4, 8];   // seconds at the top and at the end, at least and at most
const SPEED: Record<string, number> = { off: 0, slow: 0.6, normal: 1, fast: 1.6 };   // AquaPlay's setting "Description scrolling"

/**
 * A text that does not fit moves by itself the way AquaPlay's own guide does: a wait at the top, down at the pace
 * it is read, a wait at the end, and again from the top. When anything else scrolls it, it holds and waits anew.
 */
export class Glide {
  private box: HTMLElement;
  private timer = 0;
  private at = 0;
  private text: string | null = null;
  constructor(box: HTMLElement) {
    this.box = box;
    box.addEventListener('scroll', () => { if (this.text !== null && this.moved()) this.rest(); });
  }
  /** Moves this text, from its top when it is a new one; null holds it still. */
  run(text: string | null): void {
    if (text === this.text) return;
    this.text = text;
    window.clearTimeout(this.timer);
    this.box.scrollTop = this.at = 0;
    if (text !== null) this.rest();
  }
  /** Something else has scrolled it. */
  private moved(): boolean { return Math.abs(this.box.scrollTop - this.at) > 1; }
  /** Pixels a second. */
  private pace(): number {
    return this.box.scrollHeight / Math.max(1, readingTime(this.text || '')) * (SPEED[safe(() => (window as AquaWindow).Store?.settings?.().descScroll) || 'normal'] ?? 1);
  }
  /** The time to read half of what is visible, so the line being read stays about there. */
  private wait(then: () => void): void {
    window.clearTimeout(this.timer);
    this.timer = window.setTimeout(() => { if (this.box.isConnected) then(); }, 1000 * Math.min(WAIT[1], Math.max(WAIT[0], this.box.clientHeight / 2 / (this.pace() || 1))));
  }
  private to(y: number): void { this.box.scrollTop = y; this.at = this.box.scrollTop; }
  private rest(): void { this.at = this.box.scrollTop; this.wait(() => this.step()); }
  private step(): void {
    const { box } = this, pace = this.pace();
    if (!box.isConnected) return;
    if (!pace || !overflows(box) || this.moved()) { this.rest(); return; }      // switched off, it fits now, or a press the event has yet to tell
    if (atEnd(box)) { this.wait(() => { this.to(0); this.rest(); }); return; }
    this.to(box.scrollTop + 1);
    this.timer = window.setTimeout(() => this.step(), 1000 / pace);
  }
}
