// The info views shown over AquaPlay, put together from parts.ts. Built with DOM + textContent only (titles
// and plots are untrusted text), styled with AquaPlay's own theme variables so
// it follows the Aqua / OLED / custom themes.
import type { Vars } from '../../aquaplay.ts';
import type { Button } from './flow.ts';
import type { GuideView } from './programme.ts';
import type { Details } from './sources/source.ts';
import type { ParsedTitle } from './title.ts';
import type { Ranked } from './lookup.ts';
import { cssUrl, el, expandButton, fitPicture, setStatus, TextBox, thumb, showTry, type Try } from './parts.ts';
import { BAR_LAYER, SCROLLBAR } from './scroll.ts';
import { inWords, keyHint } from './texts.ts';

type Tr = (s: string, vars?: Vars) => string;

const CSS = SCROLLBAR + `
#webos-info{position:absolute;left:0;top:0;width:1920px;height:1080px;z-index:9000;background:rgba(0,0,0,.82);font-family:inherit;color:var(--text,#f2f2f4)}
#webos-info.wi-panel{background:transparent}
#webos-info.wi-panel .prog-info{z-index:9001}
#webos-info .wi-card{position:absolute;left:160px;top:120px;width:1600px;height:840px;border-radius:28px;overflow:hidden;background:var(--bg-2,#101522);box-shadow:0 30px 90px rgba(0,0,0,.6);border:1px solid var(--line,#26262d)}
#webos-info .wi-bg{position:absolute;top:0;left:0;right:0;bottom:0;background-size:cover;background-position:center;opacity:.28}
#webos-info .wi-shade{position:absolute;top:0;left:0;right:0;bottom:0;background:linear-gradient(90deg,var(--bg-2,#101522) 30%,rgba(16,21,34,.75) 70%,rgba(16,21,34,.55))}
#webos-info .wi-body{position:absolute;top:0;left:0;right:0;bottom:0;padding:56px 64px 84px;display:flex}
#webos-info .wi-poster{width:320px;height:480px;flex:none;border-radius:18px;background:var(--bg-3,#16161a) center/cover no-repeat;margin-right:56px;box-shadow:0 14px 40px rgba(0,0,0,.5)}
#webos-info .wi-main{flex:1;min-width:0;min-height:0;display:flex;flex-direction:column}
#webos-info .wi-main>*{flex:none}
#webos-info .wi-kicker{font-size:calc(24px * var(--zr,1));letter-spacing:.18em;text-transform:uppercase;color:var(--accent,#3fd8ff);margin-bottom:10px}
#webos-info .wi-title{font-size:calc(58px * var(--zr,1));font-weight:700;line-height:1.1;margin:0 0 6px}
#webos-info .wi-orig{font-size:calc(28px * var(--zr,1));color:var(--text-dim,#8e8e96);margin-bottom:18px}
#webos-info .wi-meta{font-size:calc(28px * var(--zr,1));color:var(--text-mid,#c9c9ce);margin-bottom:24px}
#webos-info .wi-meta b{color:#ffd54a;font-weight:600}
#webos-info .wi-plot{font-size:calc(29px * var(--zr,1));line-height:1.45;color:var(--text,#f2f2f4);overflow:hidden;margin-bottom:22px}
#webos-info .wi-machine{font-size:22px;color:var(--text-dim,#8e8e96)}
#webos-info .wi-people{font-size:calc(25px * var(--zr,1));color:var(--text-mid,#c9c9ce);line-height:1.5}
#webos-info .wi-people span{color:var(--text-dim,#8e8e96)}
#webos-info .wi-foot{position:absolute;left:64px;right:64px;bottom:30px;display:flex;justify-content:space-between;font-size:calc(23px * var(--zr,1));color:var(--text-dim,#8e8e96)}
#webos-info .wi-kicker.maybe{color:#ffb347}
#webos-info .wi-strip{position:absolute;left:64px;bottom:84px;height:150px;white-space:nowrap}
#webos-info .wi-thumb{display:inline-block;vertical-align:top;width:96px;height:144px;margin-right:14px;border-radius:10px;background:var(--bg-3,#16161a) center/cover no-repeat;border:3px solid transparent;opacity:.55;overflow:hidden;font-size:calc(15px * var(--zr,1));line-height:1.2;color:var(--text-mid,#c9c9ce);white-space:normal;padding:6px;box-sizing:border-box}
#webos-info .wi-thumb{position:relative}
#webos-info .wi-thumb-img{position:absolute;top:0;left:0;width:100%;height:100%;object-fit:cover}
#webos-info .wi-thumb.on{border-color:var(--accent,#3fd8ff);opacity:1}
#webos-info .wi-body.has-strip{bottom:240px;padding-bottom:4px}
#webos-info .wi-people.clamp .wi-line{white-space:nowrap;overflow:hidden}
#webos-info .wi-main>.wi-plot.scroll{flex:0 1 auto;min-height:0}
#webos-info .cut-y{-webkit-mask:${BAR_LAYER},linear-gradient(#000 calc(100% - 2.2em),transparent);mask:${BAR_LAYER},linear-gradient(#000 calc(100% - 2.2em),transparent)}
#webos-info .cut-x{-webkit-mask-image:linear-gradient(90deg,#000 calc(100% - 5em),transparent);mask-image:linear-gradient(90deg,#000 calc(100% - 5em),transparent)}
#webos-info .wi-more{align-self:flex-start;flex:none;margin:16px 0 0;padding:10px 26px;font-size:calc(24px * var(--zr,1));line-height:1.3;font-weight:600;border:2px solid var(--accent,#3fd8ff);background:var(--accent-mid,rgba(63,216,255,.45));color:#fff}
#webos-info .wi-more::after{content:'';display:inline-block;width:.42em;height:.42em;margin-left:.7em;border:solid currentColor;border-width:0 .13em .13em 0;transform:translateY(-.18em) rotate(45deg)}
#webos-info .wi-more[aria-expanded=true]::after{transform:translateY(.12em) rotate(225deg)}
#webos-info.wi-panel.left .prog-info{right:auto;left:48px}
#webos-info.wi-panel.center{background:rgba(0,0,0,.6);--zrb:var(--zr,1)}
#webos-info.wi-panel.center .prog-info{--zr:calc(var(--zrb) * 1.3);left:50%;right:auto;top:50%;width:1300px;max-width:92%;max-height:87%;transform:translate(-50%,-50%);display:flex;flex-direction:column}
#webos-info.wi-panel.center .pi-logo{flex-basis:150px;height:96px}
#webos-info .pi-next,#webos-info .pi-channel,#webos-info .ep-line{white-space:normal;text-overflow:clip}
#webos-info .wi-act{flex:none;display:flex;align-items:center;margin-top:16px}
#webos-info.center .wi-act{min-height:calc(62px * var(--zr,1))}
#webos-info .wi-act .wi-more{margin:0}
#webos-info .wi-note{flex:1;margin-left:24px;text-align:right;line-height:1.3;color:var(--accent,#3fd8ff);font-size:calc(22px * var(--zr,1))}
#webos-info .wi-off{opacity:.45;text-decoration:line-through}
#webos-info .wi-on{font-weight:600}
#webos-info .wi-loose{color:#ffb347}
#webos-info:not(.wi-busy) .wi-progress{display:none}
#webos-info .wi-progress{position:absolute;left:0;right:0;top:0;height:5px;overflow:hidden;border-radius:18px 18px 0 0;pointer-events:none}
#webos-info .wi-progress::before{content:'';position:absolute;top:0;bottom:0;left:0;width:30%;background:var(--accent,#3fd8ff);box-shadow:0 0 12px var(--accent,#3fd8ff);-webkit-animation:wi-slide 1.1s ease-in-out infinite !important;animation:wi-slide 1.1s ease-in-out infinite !important}
@keyframes wi-slide{0%{transform:translateX(-110%)}100%{transform:translateX(340%)}}
#webos-info .wi-loading .spinner{width:26px;height:26px;border-width:3px;vertical-align:middle;margin-right:12px}
#webos-info .wi-hints{margin-top:10px;font-size:calc(22px * var(--zr,1));color:var(--text-dim,#8e8e96);text-align:right}
`;

export class InfoPopup {
  private root: HTMLElement | null = null;
  private tr: Tr;
  private lang: string;
  private onOk: () => void;
  private fit: () => void = () => {};
  private text: TextBox | null = null;
  /** Writes a search's state into the big panel; null when that is not what is open. */
  update: ((note: string, busy: boolean) => void) | null = null;
  /** Shows what a running search asks for. */
  trying: ((t: Try) => void) | null = null;
  /** Marks which match is chosen, being fetched or out of reach; null when no card is open. */
  choose: ((index: number, note: string, busy: boolean) => void) | null = null;
  /** The button on screen; OK presses it. */
  button: Button = '';
  /** The small panel could not show the whole text. */
  cut = false;
  constructor(tr: Tr, lang: string, onOk: () => void = () => {}) { this.tr = tr; this.lang = lang; this.onOk = onOk; }

  t(s: string, vars?: Vars): string {
    return inWords(this.lang, (w) => this.tr(w, vars), s);
  }
  /** What a key does, for the line of hints. */
  private hint(key: string, does: string): string { return keyHint(this.lang, this.tr, key, does); }
  private scrolls(): string { return '▲▼ ' + this.t('scroll'); }

  get open(): boolean { return !!this.root; }

  private css(): void {
    if (document.getElementById('webos-info-css')) return;
    const st = document.createElement('style'); st.id = 'webos-info-css'; st.textContent = CSS; document.head.appendChild(st);
  }

  /** Replaces whatever is open with a new, empty view. */
  private frame(cls: string, tag: string, boxCls: string): HTMLElement {
    this.css();
    this.close();
    const root = el('div', cls); root.id = 'webos-info'; root.setAttribute('role', 'dialog');
    const box = el(tag, boxCls);
    root.appendChild(box);
    (document.getElementById('stage') || document.body).appendChild(root);
    this.root = root;
    return box;
  }

  /** What kind of match this is, and which episode. */
  private kicker(d: Details, parsed: ParsedTitle, sure: boolean, anySure: boolean): HTMLElement {
    const { season: s, episode: e } = parsed;
    const kind = s && e ? this.t('S{s} · E{e}', { s, e }) : e ? this.t('Episode {n}', { n: e }) : s ? this.t('Season {n}', { n: s })
      : this.t(d.kind === 'series' ? 'Series' : d.kind === 'show' ? 'TV programme' : 'Film');
    return el('div', 'wi-kicker' + (sure ? '' : ' maybe'), sure ? kind : `${this.t(anySure ? 'Possible match' : 'Similar titles')}  ·  ${kind}`);
  }

  private meta(d: Details): HTMLElement {
    const mins = /^(?:(\d+)\s*h\s*)?(\d+)\s*min/i.exec(d.runtime || '');
    const bits = [d.year, d.genres.slice(0, 3).join(', '), mins ? `${+(mins[1] || 0) * 60 + +mins[2]} ${this.t('min')}` : d.runtime].filter(Boolean);
    const meta = el('div', 'wi-meta', bits.join('  ·  '));
    if (d.rating) meta.append(bits.length ? '  ·  ' : '', el('b', '', '★ ' + d.rating));
    return meta;
  }

  private people(d: Details, detail: boolean): HTMLElement {
    const people = el('div', 'wi-people' + (detail ? '' : ' clamp'));
    for (const [label, names] of [['Director', d.director], ['Cast', d.cast]] as [string, string[]][]) {
      if (!names.length) continue;
      const line = el('div', 'wi-line');
      line.append(el('span', '', this.t(label) + ': '), names.join(', '));
      people.appendChild(line);
    }
    return people;
  }

  /** The other matches as posters (◀ ▶ moves along them). */
  private strip(list: Ranked[], index: number): HTMLElement {
    const strip = el('div', 'wi-strip');         // lookup.ts keeps no more matches than fit
    list.forEach((c, i) => strip.appendChild(thumb(c.kind, c.name + (c.year ? ` (${c.year})` : ''), c.poster, i === index)));
    return strip;
  }

  /** The film card. */
  show(d: Details, parsed: ParsedTitle, index: number, list: Ranked[], detail: boolean): void {
    const card = this.frame('', 'div', 'wi-card');
    const bg = el('div', 'wi-bg'); if (d.background) bg.style.backgroundImage = cssUrl(d.background);
    const body = el('div', 'wi-body'), main = el('div', 'wi-main'), strips = list.length > 1 && !detail;
    card.append(bg, el('div', 'wi-shade'), body);
    if (d.poster) {                                // no picture: no box, the text takes the room
      const poster = el('div', 'wi-poster');
      body.appendChild(poster);
      void fitPicture(poster, d.poster, d.kind);
    }
    body.appendChild(main);
    main.append(this.kicker(d, parsed, !list[index] || list[index].sure, list.some((c) => c.sure)), el('h1', 'wi-title', d.name));
    if (d.originalName && d.originalName !== d.name) main.appendChild(el('div', 'wi-orig', d.originalName));
    main.appendChild(this.meta(d));
    if (d.plot) {
      this.text = new TextBox('wi-plot ' + (detail ? 'scroll' : 'clamp'), d.plot);
      if (d.machine) this.text.box.appendChild(el('span', 'wi-machine', `  (${this.t('Machine translation')})`));
      main.appendChild(this.text.box);
    }
    const people = this.people(d, detail), more = expandButton(this.lang, detail, this.onOk);
    main.append(people, more);
    const strip = strips ? this.strip(list, index) : null;
    if (strip) {
      card.appendChild(strip);
      const a = strip.getBoundingClientRect(), b = main.getBoundingClientRect();
      if (a.right > b.left && a.left < b.right) body.classList.add('has-strip');      // a few fit under the poster: the text keeps its room
    }
    const foot = el('div', 'wi-foot'), left = el('span'), right = el('span');
    foot.append(left, right);
    card.append(foot, el('div', 'wi-progress'));

    const text = this.text;
    this.fit = () => {
      if (detail) { this.button = 'less'; if (text) text.fade(); }
      else this.button = this.fitMain(main, people, more, text) ? 'more' : '';
      const others = (i: number) => `◀ ${i + 1} / ${list.length} ▶  `;
      left.textContent = strips ? others(index) + this.t('Other matches') : detail && text && text.hidden ? this.scrolls() : '';
      this.choose = strip && ((i, note, busy) => {
        Array.from(strip.children).forEach((t, k) => t.classList.toggle('on', k === i));
        setStatus(left, others(i) + (note || this.t('Other matches')), busy);
        this.root!.classList.toggle('wi-busy', busy);
      });
      const keys = detail ? [`${this.t('Info')}: ${this.t('TV guide')}`]
        : [!this.button && this.hint('OK', 'Close'), this.hint('Hold Info', 'refresh')];
      right.textContent = `${keys.filter(Boolean).join('   ·   ')}   ·   ${d.source.join(' · ')}`;
    };
    this.fit();
    if (text) text.move();
  }

  /**
   * Everything that fits is shown whole, without a button. Otherwise as many whole lines (at least 2)
   * as leave room for it. True when something is hidden.
   */
  private fitMain(main: HTMLElement, people: HTMLElement, more: HTMLElement, text: TextBox | null): boolean {
    const lines = Array.from(people.children), plot = text && text.box, over = () => main.scrollHeight > main.clientHeight + 2;
    more.style.display = 'none'; people.style.display = ''; people.classList.remove('clamp');
    lines.forEach((l) => l.classList.remove('cut-x'));
    if (plot) { plot.style.maxHeight = ''; plot.classList.remove('cut-y', 'webos-bar'); }
    if (!over()) return false;
    more.style.display = ''; people.classList.add('clamp');
    for (let n = 14; plot && n >= 2; n--) { plot.style.maxHeight = n * 1.45 + 'em'; if (!over()) break; }
    if (over()) people.style.display = 'none';     // largest text with a long title: names wait in the expanded card
    lines.forEach((l) => l.classList.toggle('cut-x', l.scrollWidth > l.clientWidth + 2));
    if (text) text.fade();
    return true;
  }

  /**
   * The guide's own text in AquaPlay's own programme panel: its markup and classes, filled the
   * way AquaPlay fills it (episode, time, progress, time left, "Next"), so the two look the same.
   * `less`: the big one shows what the small one could not, and OK goes back to that.
   */
  guide(p: GuideView, place: 'left' | 'right' | 'center', less = false): void {
    const center = place === 'center';
    const aside = this.frame('wi-panel' + (place === 'right' ? '' : ' ' + place), 'aside', 'prog-info');
    const head = el('div', 'pi-head'), heads = el('div', 'pi-heads'), title = el('div', 'pi-title', p.title), logo = el('span', 'pi-logo' + (p.logo ? '' : ' blank'));
    title.setAttribute('dir', 'auto');
    heads.append(el('div', 'pi-channel', p.channel || this.t('TV guide')), title);
    if (p.ep) heads.appendChild(el('div', 'pi-ep ep-line', p.ep));
    if (p.logo) logo.style.backgroundImage = p.logo;
    head.append(heads, logo);
    aside.appendChild(head);
    if (p.time) {
      const meta = el('div', 'pi-meta'), bar = el('i', 'pi-bar'), fill = el('b');
      fill.style.width = (p.progress || 0).toFixed(1) + '%'; bar.appendChild(fill);
      if (p.progress === undefined) bar.style.visibility = 'hidden';
      meta.append(el('span', 'pi-time', p.time), bar, el('span', 'pi-left', p.left || ''));
      aside.appendChild(meta);
    }
    const body = el('div', 'pi-body'), act = el('div', 'wi-act'), more = expandButton(this.lang, less, this.onOk), status = el('span', 'wi-note'), hints = el('div', 'wi-hints');
    const text = this.text = new TextBox('pi-desc', p.desc || '');
    status.setAttribute('role', 'status');         // read out by a screen reader when it changes
    body.appendChild(text.box);
    act.append(more, status);
    aside.append(body, act, el('div', 'pi-next', p.next || ''));
    if (center) aside.append(hints, el('div', 'wi-progress'));
    const show = (button: Button) => { this.button = button; more.style.display = button ? '' : 'none'; };
    this.fit = () => {
      if (center) return;
      show('');
      this.cut = text.fade();
      if (this.cut) { show('more'); text.fade(); }
    };
    show(less ? 'less' : '');
    this.fit();
    text.move();
    // The big panel is built once. A search only writes into places that are already there, so nothing moves.
    this.trying = center ? (t) => showTry(status, this.t(t.loose ? 'Similar titles' : 'Looking it up'), t) : null;
    this.update = center ? (note, busy) => {
      setStatus(status, note, busy);
      this.root!.classList.toggle('wi-busy', busy);
      const hint = () => { hints.textContent = [text.fade() && this.scrolls(), this.hint('Info', 'search databases'), !less && this.hint('OK', 'Close')].filter(Boolean).join('   ·   '); };
      hint(); hint();                               // the line itself takes room: measured again with it in place
    } : null;
  }

  scroll(dy: number): void {
    if (this.text) this.text.scroll(dy);
  }

  close(): void {
    if (this.root && this.root.parentNode) this.root.parentNode.removeChild(this.root);
    this.root = this.text = this.update = this.trying = this.choose = null;
    this.fit = () => {};
    this.button = '';
    this.cut = false;
  }
}
