// The info card shown over AquaPlay. Built with DOM + textContent only (titles
// and plots are untrusted text), styled with AquaPlay's own theme variables so
// it follows the Aqua / OLED / custom themes.
import type { Details } from './sources.ts';
import type { ParsedTitle } from './title.ts';
import type { Ranked } from './lookup.ts';

type Tr = (s: string, vars?: Record<string, string | number>) => string;

// Strings AquaPlay already translates into its 25 languages; ours fall back to English.
const OWN: Record<string, Record<string, string>> = {
  ru: { 'Similar titles': 'Похожие названия', 'Red: refresh': 'Красная: обновить', 'Back: to matches': 'Назад: к вариантам', '▲▼ scroll': '▲▼ прокрутка', 'OK: close': 'OK: закрыть', 'Back: smaller': 'Назад: меньше', 'OK: bigger': 'OK: крупнее', 'OK: more': 'OK: подробнее', 'OK: smaller': 'OK: свернуть', 'TV programme': 'Телепередача', 'TV guide': 'Телегид', 'Not found in film databases': 'В кинобазах не найдено', 'Info: TV guide': 'Info: телегид', 'Info: search databases': 'Info: поиск в базах', min: 'мин', 'Machine translation': 'Машинный перевод', 'Possible match': 'Возможное совпадение', Series: 'Сериал', Movie: 'Фильм', 'Looking it up…': 'Ищем…', 'Other matches': 'Другие варианты', 'Could not reach the lookup service': 'Сервис поиска недоступен', 'Not found for': 'Не найдено:' },
  uk: { 'Similar titles': 'Схожі назви', 'Red: refresh': 'Червона: оновити', 'Back: to matches': 'Назад: до варіантів', '▲▼ scroll': '▲▼ прокрутка', 'OK: close': 'OK: закрити', 'Back: smaller': 'Назад: менше', 'OK: bigger': 'OK: більше', 'OK: more': 'OK: докладніше', 'OK: smaller': 'OK: згорнути', 'TV programme': 'Телепередача', 'TV guide': 'Телегід', 'Not found in film databases': 'У кінобазах не знайдено', 'Info: TV guide': 'Info: телегід', 'Info: search databases': 'Info: пошук у базах', min: 'хв', 'Machine translation': 'Машинний переклад', 'Possible match': 'Можливий збіг', Series: 'Серіал', Movie: 'Фільм', 'Looking it up…': 'Шукаємо…', 'Other matches': 'Інші варіанти', 'Could not reach the lookup service': 'Сервіс пошуку недоступний', 'Not found for': 'Не знайдено:' },
  de: { 'Similar titles': 'Ähnliche Titel', 'Red: refresh': 'Rot: neu suchen', 'Back: to matches': 'Zurück: zu den Treffern', '▲▼ scroll': '▲▼ blättern', 'OK: close': 'OK: schließen', 'Back: smaller': 'Zurück: kleiner', 'OK: bigger': 'OK: größer', 'OK: more': 'OK: mehr', 'OK: smaller': 'OK: kleiner', 'TV programme': 'Sendung', 'TV guide': 'TV-Programm', 'Not found in film databases': 'In Filmdatenbanken nicht gefunden', 'Info: TV guide': 'Info: TV-Programm', 'Info: search databases': 'Info: in Datenbanken suchen', min: 'Min.', 'Machine translation': 'Maschinelle Übersetzung', 'Possible match': 'Möglicher Treffer', Series: 'Serie', Movie: 'Film', 'Looking it up…': 'Wird gesucht…', 'Other matches': 'Weitere Treffer', 'Could not reach the lookup service': 'Suchdienst nicht erreichbar', 'Not found for': 'Nicht gefunden:' },
  ro: { 'Similar titles': 'Titluri similare', 'Red: refresh': 'Roșu: reîmprospătare', 'Back: to matches': 'Înapoi: la potriviri', '▲▼ scroll': '▲▼ derulare', 'OK: close': 'OK: închide', 'Back: smaller': 'Înapoi: mai mic', 'OK: bigger': 'OK: mărește', 'OK: more': 'OK: detalii', 'OK: smaller': 'OK: restrânge', 'TV programme': 'Emisiune', 'TV guide': 'Ghid TV', 'Not found in film databases': 'Negăsit în bazele de filme', 'Info: TV guide': 'Info: ghid TV', 'Info: search databases': 'Info: caută în baze', min: 'min', 'Machine translation': 'Traducere automată', 'Possible match': 'Posibilă potrivire', Series: 'Serial', Movie: 'Film', 'Looking it up…': 'Se caută…', 'Other matches': 'Alte potriviri', 'Could not reach the lookup service': 'Serviciul de căutare nu răspunde', 'Not found for': 'Nu s-a găsit:' },
};

const CSS = `
#webos-info{position:absolute;left:0;top:0;width:1920px;height:1080px;z-index:9000;background:rgba(0,0,0,.82);font-family:inherit;color:var(--text,#f2f2f4)}
#webos-info.wi-panel{background:transparent}
#webos-info.wi-panel .prog-info{z-index:9001}
#webos-info .wi-card{position:absolute;left:160px;top:120px;width:1600px;height:840px;border-radius:28px;overflow:hidden;background:var(--bg-2,#101522);box-shadow:0 30px 90px rgba(0,0,0,.6);border:1px solid var(--line,#26262d)}
#webos-info .wi-bg{position:absolute;top:0;left:0;right:0;bottom:0;background-size:cover;background-position:center;opacity:.28}
#webos-info .wi-shade{position:absolute;top:0;left:0;right:0;bottom:0;background:linear-gradient(90deg,var(--bg-2,#101522) 30%,rgba(16,21,34,.75) 70%,rgba(16,21,34,.55))}
#webos-info .wi-body{position:absolute;top:0;left:0;right:0;bottom:0;padding:56px 64px;display:flex}
#webos-info .wi-poster{width:320px;height:480px;flex:none;border-radius:18px;background:var(--bg-3,#16161a) center/cover no-repeat;margin-right:56px;box-shadow:0 14px 40px rgba(0,0,0,.5)}
#webos-info .wi-main{flex:1;min-width:0;display:flex;flex-direction:column}
#webos-info .wi-kicker{font-size:calc(24px * var(--zr,1));letter-spacing:.18em;text-transform:uppercase;color:var(--accent,#3fd8ff);margin-bottom:10px}
#webos-info .wi-title{font-size:calc(58px * var(--zr,1));font-weight:700;line-height:1.1;margin:0 0 6px}
#webos-info .wi-orig{font-size:calc(28px * var(--zr,1));color:var(--text-dim,#8e8e96);margin-bottom:18px}
#webos-info .wi-meta{font-size:calc(28px * var(--zr,1));color:var(--text-mid,#c9c9ce);margin-bottom:24px}
#webos-info .wi-meta b{color:#ffd54a;font-weight:600}
#webos-info .wi-plot{font-size:calc(29px * var(--zr,1));line-height:1.45;color:var(--text,#f2f2f4);max-height:300px;overflow:hidden;margin-bottom:22px}
#webos-info .wi-people{font-size:calc(25px * var(--zr,1));color:var(--text-mid,#c9c9ce);line-height:1.5}
#webos-info .wi-people span{color:var(--text-dim,#8e8e96)}
#webos-info .wi-foot{position:absolute;left:64px;right:64px;bottom:30px;display:flex;justify-content:space-between;font-size:calc(23px * var(--zr,1));color:var(--text-dim,#8e8e96)}
#webos-info .wi-kicker.maybe{color:#ffb347}
#webos-info .wi-strip{position:absolute;left:64px;bottom:84px;height:150px;white-space:nowrap}
#webos-info .wi-thumb{display:inline-block;vertical-align:top;width:96px;height:144px;margin-right:14px;border-radius:10px;background:var(--bg-3,#16161a) center/cover no-repeat;border:3px solid transparent;opacity:.55;overflow:hidden;font-size:calc(15px * var(--zr,1));line-height:1.2;color:var(--text-mid,#c9c9ce);white-space:normal;padding:6px;box-sizing:border-box}
#webos-info .wi-thumb{position:relative}
#webos-info .wi-thumb-img{position:absolute;top:0;left:0;width:100%;height:100%;object-fit:cover}
#webos-info .wi-thumb.on{border-color:var(--accent,#3fd8ff);opacity:1}
#webos-info .wi-body.has-strip{bottom:240px}
#webos-info .wi-plot.clamp{display:-webkit-box;-webkit-box-orient:vertical;-webkit-line-clamp:4;max-height:none}
#webos-info .wi-people.clamp .wi-line{display:block;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
#webos-info .wi-plot.scroll{max-height:520px;overflow:hidden}
#webos-info.wi-panel.left .prog-info{right:auto;left:48px}
#webos-info.wi-panel.center{background:rgba(0,0,0,.6);--zrb:var(--zr,1)}
#webos-info.wi-panel.center .prog-info{--zr:calc(var(--zrb) * 1.3);left:50%;right:auto;top:50%;width:1300px;max-height:940px;transform:translate(-50%,-50%);display:flex;flex-direction:column}
#webos-info.wi-panel.center .pi-desc{overflow:hidden;max-height:520px}
#webos-info.wi-panel.center .pi-logo{flex-basis:150px;height:96px}
#webos-info .wi-note{color:var(--accent,#3fd8ff);margin:0 0 12px;font-size:calc(22px * var(--zr,1))}
#webos-info .wi-progress{position:absolute;left:0;right:0;top:0;height:5px;overflow:hidden;border-radius:18px 18px 0 0;pointer-events:none}
#webos-info .wi-progress::before{content:'';position:absolute;top:0;bottom:0;left:0;width:30%;background:var(--accent,#3fd8ff);box-shadow:0 0 12px var(--accent,#3fd8ff);-webkit-animation:wi-slide 1.1s ease-in-out infinite !important;animation:wi-slide 1.1s ease-in-out infinite !important}
@keyframes wi-slide{0%{transform:translateX(-110%)}100%{transform:translateX(340%)}}
#webos-info .wi-loading .spinner{width:26px;height:26px;border-width:3px;vertical-align:middle;margin-right:12px}
#webos-info .wi-hints{margin-top:10px;font-size:calc(18px * var(--zr,1));color:var(--text-dim,#8e8e96);text-align:right}
#webos-info .wi-msg{margin:auto;font-size:calc(36px * var(--zr,1));color:var(--text-mid,#c9c9ce);text-align:center;max-width:1100px}
`;

function el(tag: string, cls?: string, text?: string): HTMLElement {
  const e = document.createElement(tag);
  if (cls) e.className = cls;
  if (text) e.textContent = text;
  return e;
}
const cssUrl = (u: string) => `url("${encodeURI(u).replace(/"/g, '%22')}")`;

// Neutral "no picture" icons by kind (inline SVG: LG's font has no symbol glyphs). Never a channel logo,
// which would suggest the programme belongs to that channel.
const ICON_PATH: Record<string, string> = {
  movie: '<rect x="8" y="24" width="48" height="30" rx="3"/><path d="M8 24h48M7 18l46-8 2 7-46 8zM17 15l4 6M29 13l4 6M41 11l4 6"/>',
  series: '<rect x="14" y="8" width="42" height="30" rx="3"/><rect x="8" y="16" width="42" height="30" rx="3"/><path d="M20 56h20M30 46v10"/>',
  show: '<rect x="6" y="14" width="52" height="34" rx="4"/><path d="M22 4l10 10 10-10M20 56h24"/>',
};
export const placeholder = (kind: string) => 'url("data:image/svg+xml,' + encodeURIComponent(
  `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 64" fill="none" stroke="#8e8e96" stroke-width="2.5" stroke-linejoin="round" stroke-linecap="round" opacity=".7">${ICON_PATH[kind] || ICON_PATH.movie}</svg>`) + '")';

/**
 * Shows the picture only once it has loaded: posters fill the box, wide pictures (title cards, logos)
 * are shown whole. If it fails, the box is removed and the text takes the room. One request,
 * which the browser reuses for the box.
 */
function fitPicture(box: HTMLElement, url: string): void {
  box.style.visibility = 'hidden';
  const probe = new Image();
  probe.onload = () => {
    if (!probe.naturalWidth) { probe.onerror?.(new Event('error')); return; }
    box.style.backgroundImage = cssUrl(url);
    if (probe.naturalWidth / Math.max(1, probe.naturalHeight) > 0.8) { box.style.backgroundSize = 'contain'; box.style.backgroundColor = '#000'; }
    box.style.visibility = '';
  };
  probe.onerror = () => { if (box.parentNode) box.parentNode.removeChild(box); };
  probe.src = url;
}

export interface GuideView { title: string; desc: string; channel?: string; time?: string; logo?: string; ep?: string; progress?: number; left?: string; next?: string }

export class InfoPopup {
  private root: HTMLElement | null = null;
  private tr: Tr;
  private lang: string;
  constructor(tr: Tr, lang: string) { this.tr = tr; this.lang = lang; }

  t(s: string, vars?: Record<string, string | number>): string {
    const own = OWN[this.lang] && OWN[this.lang][s];
    if (own) return own;
    const v = this.tr(s, vars);
    return v || s;
  }

  get open(): boolean { return !!this.root; }

  private css(): void {
    if (document.getElementById('webos-info-css')) return;
    const st = document.createElement('style'); st.id = 'webos-info-css'; st.textContent = CSS; document.head.appendChild(st);
  }

  private frame(): HTMLElement {
    this.css();
    this.close();
    const root = el('div'); root.id = 'webos-info';
    const card = el('div', 'wi-card');
    root.appendChild(card);
    (document.getElementById('stage') || document.body).appendChild(root);
    this.root = root;
    return card;
  }

  message(text: string, sub?: string): void {
    const card = this.frame();
    const body = el('div', 'wi-body');
    const m = el('div', 'wi-msg', text);
    if (sub) { m.appendChild(document.createElement('br')); const s = el('span', '', sub); s.style.color = 'var(--text-dim,#8e8e96)'; s.style.fontSize = '28px'; m.appendChild(s); }
    body.appendChild(m); card.appendChild(body);
  }

  show(d: Details, parsed: ParsedTitle, index: number, list: Ranked[], mode: 'lookup' | 'detail' = 'lookup', busy = false): void {
    const detail = mode === 'detail';
    const card = this.frame();
    const bg = el('div', 'wi-bg'); if (d.background) bg.style.backgroundImage = cssUrl(d.background);
    card.appendChild(bg); card.appendChild(el('div', 'wi-shade'));
    const body = el('div', 'wi-body');
    const poster = el('div', 'wi-poster');
    if (d.poster) fitPicture(poster, d.poster);
    const main = el('div', 'wi-main');

    const ep = parsed.season && parsed.episode ? this.t('S{s} · E{e}', { s: parsed.season, e: parsed.episode })
      : parsed.episode ? this.t('Episode {n}', { n: parsed.episode }) : parsed.season ? this.t('Season {n}', { n: parsed.season }) : '';
    const kind = ep || (d.kind === 'series' ? this.t('Series') : d.kind === 'show' ? this.t('TV programme') : this.t('Movie'));
    const sure = !list[index] || list[index].sure;
    const anySure = list.some((c) => c.sure);
    main.appendChild(el('div', 'wi-kicker' + (sure ? '' : ' maybe'), sure ? kind : `${this.t(anySure ? 'Possible match' : 'Similar titles')}  ·  ${kind}`));
    main.appendChild(el('h1', 'wi-title', d.name));
    if (d.originalName && d.originalName !== d.name) main.appendChild(el('div', 'wi-orig', d.originalName));
    const meta = el('div', 'wi-meta');
    const mins = /^(\d+)\s*min/i.exec(d.runtime || '');
    const runtime = mins ? `${mins[1]} ${this.t('min')}` : d.runtime;
    const bits = [d.year, d.genres.slice(0, 3).join(', '), runtime].filter(Boolean) as string[];
    meta.textContent = bits.join('  ·  ');
    if (d.rating) { meta.appendChild(document.createTextNode(bits.length ? '  ·  ' : '')); meta.appendChild(el('b', '', '★ ' + d.rating)); }
    main.appendChild(meta);
    if (d.plot) {
      const plot = el('div', 'wi-plot ' + (detail ? 'scroll' : 'clamp'), d.plot);
      if (d.machine) { const n = el('span', '', '  (' + this.t('Machine translation') + ')'); n.style.color = 'var(--text-dim,#8e8e96)'; n.style.fontSize = '22px'; plot.appendChild(n); }
      main.appendChild(plot);
    }
    const people = el('div', 'wi-people' + (detail ? '' : ' clamp'));
    const line = (label: string, names: string[]) => {
      if (!names.length) return;
      const l = el('div', 'wi-line'); l.appendChild(el('span', '', label + ': ')); l.appendChild(document.createTextNode(names.join(', '))); people.appendChild(l);
    };
    line(this.t('Director'), d.director);
    line(this.t('Cast'), d.cast);
    main.appendChild(people);
    if (d.poster) body.appendChild(poster);   // no picture: no box, the text takes the room
    body.appendChild(main); card.appendChild(body);

    // Alternatives as a poster strip (◀ ▶ moves along it), as other IPTV apps do.
    if (list.length > 1 && !detail) {
      body.classList.add('has-strip');
      const strip = el('div', 'wi-strip');
      const from = Math.max(0, Math.min(index - 3, list.length - 12));
      list.slice(from, from + 12).forEach((c, k) => {
        const th = el('div', 'wi-thumb' + (from + k === index ? ' on' : ''), `${c.name}${c.year ? ' (' + c.year + ')' : ''}`);
        th.style.backgroundImage = placeholder(c.kind); th.style.backgroundSize = '40%'; th.style.backgroundPosition = 'center 75%';
        if (c.poster) {
          const img = document.createElement('img');
          img.className = 'wi-thumb-img';
          img.onerror = () => { if (img.parentNode) img.parentNode.removeChild(img); };
          img.onload = () => { if (img.naturalWidth / Math.max(1, img.naturalHeight) > 0.8) { img.style.objectFit = 'contain'; img.style.background = '#000'; } };
          img.src = c.poster;
          th.appendChild(img);
        }
        strip.appendChild(th);
      });
      card.appendChild(strip);
    }

    const foot = el('div', 'wi-foot');
    if (busy) card.appendChild(el('div', 'wi-progress'));
    const left = busy ? (() => { const s = el('span', 'wi-loading'); s.appendChild(el('i', 'spinner')); s.appendChild(document.createTextNode(this.t('Looking it up…'))); return s; })()
      : el('span', '', !detail && list.length > 1 ? `◀ ${index + 1} / ${list.length} ▶  ${this.t('Other matches')}` : detail ? this.t('▲▼ scroll') : '');
    foot.appendChild(left);
    const keys = detail ? [this.t(list.length > 1 ? 'Back: to matches' : 'Back'), this.t('Info: TV guide')] : ['Info / ' + this.t('OK: more'), this.t('Red: refresh')];
    foot.appendChild(el('span', '', `${keys.join('   ·   ')}   ·   ${d.source.join(' · ')}`));
    card.appendChild(foot);
  }

  /**
   * The guide's own text in AquaPlay's own programme panel: its markup and classes, filled the
   * way AquaPlay fills it (episode, time, progress, time left, "Next"), so the two look the same.
   */
  guide(p: GuideView, note?: string, place: 'left' | 'right' | 'center' = 'right', hints?: string, busy = false): void {
    this.css();
    this.close();
    const root = el('div'); root.id = 'webos-info'; root.className = 'wi-panel' + (place === 'right' ? '' : ' ' + place);
    const aside = el('aside', 'prog-info');
    const head = el('div', 'pi-head'), heads = el('div', 'pi-heads');
    heads.appendChild(el('div', 'pi-channel', p.channel || this.t('TV guide')));
    const title = el('div', 'pi-title', p.title); title.setAttribute('dir', 'auto'); heads.appendChild(title);
    if (p.ep) heads.appendChild(el('div', 'pi-ep ep-line', p.ep));
    head.appendChild(heads);
    const logo = el('span', 'pi-logo' + (p.logo ? '' : ' blank')); if (p.logo) logo.style.backgroundImage = p.logo; head.appendChild(logo);
    aside.appendChild(head);
    if (p.time) {
      const meta = el('div', 'pi-meta');
      meta.appendChild(el('span', 'pi-time', p.time));
      const bar = el('i', 'pi-bar'), fill = el('b'); fill.style.width = (p.progress || 0).toFixed(1) + '%'; bar.appendChild(fill);
      if (p.progress === undefined) bar.style.visibility = 'hidden';
      meta.appendChild(bar);
      meta.appendChild(el('span', 'pi-left', p.left || ''));
      aside.appendChild(meta);
    }
    const body = el('div', 'pi-body');
    // A status line above the text; while busy it carries AquaPlay's own spinner.
    if (note) {
      const n = el('div', 'wi-note' + (busy ? ' wi-loading' : ''));
      if (busy) n.appendChild(el('i', 'spinner'));                 // AquaPlay's own spinner, the one animation it allows
      n.appendChild(document.createTextNode(note));
      body.appendChild(n);
    }
    if (busy) aside.appendChild(el('div', 'wi-progress'));
    const desc = el('div', 'pi-desc', p.desc || ''); desc.setAttribute('dir', 'auto'); body.appendChild(desc);
    aside.appendChild(body);
    aside.appendChild(el('div', 'pi-next', p.next || ''));
    if (hints) aside.appendChild(el('div', 'wi-hints', hints));
    root.appendChild(aside);
    (document.getElementById('stage') || document.body).appendChild(root);
    this.root = root;
  }

  scroll(dy: number): void {
    const p = this.root && (this.root.querySelector('.wi-plot, .pi-desc') as HTMLElement | null);
    if (p) p.scrollTop += dy;
  }

  close(): void {
    if (this.root && this.root.parentNode) this.root.parentNode.removeChild(this.root);
    this.root = null;
  }
}
