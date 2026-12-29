// The building blocks of every info view. The guide panel and the film card are put together from these,
// so text, button and status line look and behave the same in both; a fix here reaches every view.
import { expandWords, shortened } from './texts.ts';

export function el(tag: string, cls?: string, text?: string): HTMLElement {
  const e = document.createElement(tag);
  if (cls) e.className = cls;
  if (text) e.textContent = text;
  return e;
}
export const cssUrl = (u: string) => `url("${encodeURI(u).replace(/"/g, '%22')}")`;

// Neutral "no picture" icons by kind (inline SVG: LG's font has no symbol glyphs). Never a channel logo,
// which would suggest the programme belongs to that channel.
const ICON_PATH: Record<string, string> = {
  movie: '<rect x="8" y="24" width="48" height="30" rx="3"/><path d="M8 24h48M7 18l46-8 2 7-46 8zM17 15l4 6M29 13l4 6M41 11l4 6"/>',
  series: '<rect x="14" y="8" width="42" height="30" rx="3"/><rect x="8" y="16" width="42" height="30" rx="3"/><path d="M20 56h20M30 46v10"/>',
  show: '<rect x="6" y="14" width="52" height="34" rx="4"/><path d="M22 4l10 10 10-10M20 56h24"/>',
};
const placeholder = (kind: string) => 'url("data:image/svg+xml,' + encodeURIComponent(
  `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 64" fill="none" stroke="#8e8e96" stroke-width="2.5" stroke-linejoin="round" stroke-linecap="round" opacity=".7">${ICON_PATH[kind] || ICON_PATH.movie}</svg>`) + '")';

const icon = (box: HTMLElement, kind: string) => { box.style.backgroundImage = placeholder(kind); box.style.backgroundSize = '40%'; box.style.backgroundPosition = 'center 75%'; };

/** The picture once it has loaded; null when it fails or takes longer than `ms`. A service may give an address where no picture is. */
export const loadPicture = (url: string, ms = 0): Promise<HTMLImageElement | null> => new Promise((done) => {
  const img = new Image();
  if (ms) setTimeout(() => done(null), ms);
  img.onload = () => done(img.naturalWidth > 1 ? img : null);
  img.onerror = () => done(null);
  img.src = url;
});

/** Posters fill their box; wide pictures (title cards, logos) are shown whole. */
const isWide = (img: HTMLImageElement) => img.naturalWidth / Math.max(1, img.naturalHeight) > 0.8;

/** The poster box: an icon of its kind until the picture is there, and for good when there is none. It keeps its place, so the text never moves. */
export async function fitPicture(box: HTMLElement, url: string, kind: string): Promise<void> {
  icon(box, kind);
  const img = await loadPicture(url);
  if (!img) return;
  box.style.backgroundSize = box.style.backgroundPosition = '';
  box.style.backgroundImage = cssUrl(url);
  if (isWide(img)) { box.style.backgroundSize = 'contain'; box.style.backgroundColor = '#000'; }
}

/** One of the other matches: an icon of its kind until its picture is there. */
export function thumb(kind: string, text: string, poster: string | undefined, chosen: boolean): HTMLElement {
  const box = el('div', 'wi-thumb' + (chosen ? ' on' : ''), text);
  icon(box, kind);
  if (poster) void loadPicture(poster).then((img) => {
    if (!img) return;
    img.className = 'wi-thumb-img';
    if (isWide(img)) { img.style.objectFit = 'contain'; img.style.background = '#000'; }
    box.appendChild(img);
  });
  return box;
}

/** Any description: never ends in dots, fades while there is more below, scrolls, and can say that it ends here. */
export class TextBox {
  readonly box: HTMLElement;
  /** Says that a shortened text has nothing more; hidden it keeps its room. */
  end: HTMLElement | null = null;
  constructor(cls: string, text: string, ends = '') {
    const whole = shortened(text);
    this.box = el('div', cls, whole || text);
    this.box.setAttribute('dir', 'auto');
    if (whole && ends) this.end = this.box.appendChild(el('div', 'wi-end', ends));
  }
  /** Some of it does not fit. */
  get hidden(): boolean { return this.box.scrollHeight > this.box.clientHeight + 2; }
  fade(): boolean {
    this.box.classList.toggle('cut-y', this.box.scrollTop + this.box.clientHeight < this.box.scrollHeight - 2);
    return this.hidden;
  }
  scroll(dy: number): void { this.box.scrollTop += dy; this.fade(); }
}

/** AquaPlay's own button, drawn focused: it is the only control in a view, and OK presses it. */
export function expandButton(lang: string, less: boolean, press: () => void): HTMLElement {
  const b = el('button', 'btn focused wi-more');
  b.onclick = press;
  labelButton(b, lang, less);
  return b;
}
export function labelButton(b: HTMLElement, lang: string, less: boolean): void {
  b.textContent = expandWords(lang)[less ? 1 : 0];
  b.setAttribute('aria-expanded', String(less));
}

/** Writes a status, with AquaPlay's own spinner while busy, the one animation it allows. */
export function setStatus(line: HTMLElement, text: string, busy: boolean): void {
  line.classList.toggle('wi-loading', busy);
  line.textContent = text;
  if (busy) line.insertBefore(el('i', 'spinner'), line.firstChild);
}
