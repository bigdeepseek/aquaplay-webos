// HLS subtitle renditions (#EXT-X-MEDIA TYPE=SUBTITLES, WebVTT), which webOS neither shows nor
// exposes as text tracks. The bridge reads them itself and hands each cue to AquaPlay through
// onsubtitlechange, as Samsung's player does, so AquaPlay's own renderer, size and delay apply.
//
// Sync (measured on a webOS TV): for live HLS, video.currentTime counts from the first segment
// webOS loaded, and seekable.start(0) is the first segment of the current live playlist.
// So stream time (PTS) = currentTime + (PTS of that first segment − seekable.start(0)); the
// offset stays constant for the whole session. WebVTT cue times map to PTS via X-TIMESTAMP-MAP.

import { tsPts } from './ts.ts';

export interface SubRendition { lang: string; name: string; uri: string }
export interface Cue { start: number; end: number; text: string }

const WRAP = 2 ** 33 / 90000;            // MPEG-TS PTS rolls over every ~26.5 h
const attr = (l: string, k: string) => (new RegExp(k + '="([^"]*)"').exec(l) || [])[1] || '';
const abs = (uri: string, base: string) => { try { return new URL(uri, base).href; } catch { return uri; } };

/** Subtitle renditions and the first variant (its playlist carries the segment PTS) of a master playlist. */
export function subRenditions(master: string, base: string): { subs: SubRendition[]; variant: string } {
  const subs: SubRendition[] = [];
  let variant = '', next = false;
  for (const l of master.split(/\r?\n/)) {
    if (/^#EXT-X-MEDIA:.*TYPE=SUBTITLES/.test(l) && attr(l, 'URI')) subs.push({ lang: attr(l, 'LANGUAGE'), name: attr(l, 'NAME'), uri: abs(attr(l, 'URI'), base) });
    else if (/^#EXT-X-STREAM-INF/.test(l)) next = true;
    else if (next && l.trim() && !l.startsWith('#')) { if (!variant) variant = abs(l.trim(), base); next = false; }
  }
  return { subs, variant };
}

/** Segment URLs of a media playlist, oldest first. */
export function segments(playlist: string, base: string): string[] {
  return playlist.split(/\r?\n/).filter((l) => l.trim() && !l.startsWith('#')).map((l) => abs(l.trim(), base));
}

const clock = (s: string) => { const p = s.split(':').map(Number); return p.length === 3 ? p[0] * 3600 + p[1] * 60 + p[2] : p[0] * 60 + p[1]; };

/** WebVTT cues in stream time (seconds of PTS), plain text. */
export function parseVtt(vtt: string): Cue[] {
  const map = /X-TIMESTAMP-MAP=([^\r\n]+)/.exec(vtt);
  const mpegts = map ? Number((/MPEGTS:(\d+)/.exec(map[1]) || [])[1] || 0) / 90000 : 0;
  const local = map ? clock((/LOCAL:([\d:.]+)/.exec(map[1]) || [])[1] || '0:0') : 0;
  const shift = map ? mpegts - local : 0;
  const out: Cue[] = [];
  for (const block of vtt.split(/\r?\n\r?\n/)) {
    const lines = block.split(/\r?\n/);
    const i = lines.findIndex((l) => l.includes('-->'));
    if (i < 0) continue;
    const m = /([\d:.]+)\s*-->\s*([\d:.]+)/.exec(lines[i]);
    if (!m) continue;
    const text = lines.slice(i + 1).join('\n').replace(/<[^>]*>/g, '').replace(/&amp;/g, '&').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&nbsp;/g, ' ').replace(/[ \t]+$/gm, '').trim();
    if (text) out.push({ start: clock(m[1]) + shift, end: clock(m[2]) + shift, text });
  }
  return out;
}

/** Cue text at stream time `pts` (PTS rollover-safe), and ms until it changes. */
export function activeAt(cues: Cue[], pts: number): { text: string; ms: number } {
  const near = (t: number) => { let d = (t - pts) % WRAP; if (d > WRAP / 2) d -= WRAP; if (d < -WRAP / 2) d += WRAP; return d; };
  const on = cues.filter((c) => near(c.start) <= 0 && near(c.end) > 0);
  return on.length ? { text: on.map((c) => c.text).join('\n'), ms: Math.round(Math.min(...on.map((c) => near(c.end))) * 1000) } : { text: '', ms: 0 };
}

export type Get = (url: string, range?: string) => Promise<{ text?: string; bytes?: Uint8Array }>;

const xhrGet: Get = (url, range) => new Promise((ok, fail) => {
  const x = new XMLHttpRequest();
  x.open('GET', url, true);
  x.timeout = 8000;
  if (range) { x.responseType = 'arraybuffer'; x.setRequestHeader('Range', 'bytes=' + range); }
  x.onload = () => (x.status >= 200 && x.status < 300 ? ok(range ? { bytes: new Uint8Array(x.response as ArrayBuffer) } : { text: x.responseText }) : fail(new Error(String(x.status))));
  x.onerror = x.ontimeout = () => fail(new Error('network'));
  x.send();
});

/** Follows one live subtitle rendition while it is selected; emit('') clears. */
export class HlsSubs {
  private cues: Cue[] = [];
  private seen = new Set<string>();
  private offset: number | null = null;
  private timers: ReturnType<typeof setInterval>[] = [];
  private shown = '';
  private stopped = false;

  readonly for: SubRendition;
  private readonly video: HTMLVideoElement;
  private readonly variant: string;
  private readonly emit: (ms: number, text: string) => void;
  private readonly get: Get;
  constructor(video: HTMLVideoElement, sub: SubRendition, variant: string, emit: (ms: number, text: string) => void, get: Get = xhrGet) {
    this.video = video; this.for = sub; this.variant = variant; this.emit = emit; this.get = get;
  }

  start(): void {
    void this.sync(); void this.poll();
    this.timers.push(setInterval(() => void this.poll(), 3000));
    this.timers.push(setInterval(() => void this.sync(), 60000));
    this.timers.push(setInterval(() => this.tick(), 200));
  }

  stop(): void {
    this.stopped = true;
    this.timers.forEach(clearInterval);
    this.timers = [];
    if (this.shown) this.emit(0, '');
    this.shown = '';
  }

  /** PTS offset = first segment's PTS − seekable.start; accepted when two readings agree. */
  private async sync(): Promise<void> {
    const v = this.video;
    if (!this.variant) return;
    let prev: number | null = null;
    for (let i = 0; i < 3 && !this.stopped; i++) {
      try {
        const pl = await this.get(this.variant);
        const at = v.seekable.length ? v.seekable.start(0) : NaN;
        const first = segments(pl.text || '', this.variant)[0];
        const pts = first ? tsPts((await this.get(first, '0-18799')).bytes || new Uint8Array()) : null;
        if (pts === null || !isFinite(at)) return;
        const off = pts - at;
        if (prev !== null && Math.abs(off - prev) < 0.3) { this.offset = off; return; }
        prev = off;
      } catch { return; }
    }
  }

  private async poll(): Promise<void> {
    try {
      const pl = await this.get(this.for.uri);
      for (const seg of segments(pl.text || '', this.for.uri).slice(-6)) {
        if (this.stopped || this.seen.has(seg)) continue;
        this.seen.add(seg);
        this.cues.push(...parseVtt((await this.get(seg)).text || ''));
      }
      // Bounded memory: keep the last ~40 segments' worth.
      if (this.cues.length > 400) this.cues = this.cues.slice(-200);
      if (this.seen.size > 60) this.seen = new Set([...this.seen].slice(-30));
    } catch { /* next poll retries */ }
  }

  private tick(): void {
    if (this.offset === null) return;
    const { text, ms } = activeAt(this.cues, this.video.currentTime + this.offset);
    if (text === this.shown) return;
    this.shown = text;
    this.emit(ms, text);
  }
}
