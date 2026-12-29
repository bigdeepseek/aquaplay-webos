// HLS subtitle renditions (#EXT-X-MEDIA TYPE=SUBTITLES, WebVTT), which webOS neither shows nor
// exposes as text tracks. The bridge reads them itself and hands each cue to AquaPlay through
// onsubtitlechange, as Samsung's player does, so AquaPlay's own renderer, size and delay apply.
//
// Sync (as webOS behaves): for live HLS, video.currentTime counts from the first segment
// webOS loaded, and seekable.start(0) is the first segment of the current live playlist.
// So stream time (PTS) = currentTime + (PTS of that first segment − seekable.start(0)); the
// offset stays constant for the whole session. WebVTT cue times map to PTS via X-TIMESTAMP-MAP.

import { getBytes, getText, type GetBytes, type GetText } from '../net.ts';
import { segments, type SubRendition } from './hls.ts';
import { tsPts } from './ts.ts';

interface Cue { start: number; end: number; text: string }

const PTS_BYTES = 18800;                 // enough for the first stream time
const WRAP = 2 ** 33 / 90000;            // MPEG-TS PTS rolls over every ~26.5 h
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

/** Follows one live subtitle rendition while it is selected; emit('') clears. */
export class HlsSubs {
  private cues: Cue[] = [];
  private seen = new Set<string>();
  private offset: number | null = null;
  private timers: ReturnType<typeof setInterval>[] = [];
  private shown = '';
  private stopped = false;
  private polling = false;

  readonly for: SubRendition;
  private readonly video: HTMLVideoElement;
  private readonly variant: string;
  private readonly emit: (ms: number, text: string) => void;
  private readonly get: { text: GetText; bytes: GetBytes };
  constructor(video: HTMLVideoElement, sub: SubRendition, variant: string, emit: (ms: number, text: string) => void, get = { text: getText, bytes: getBytes }) {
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
        const pl = await this.get.text(this.variant);
        const at = v.seekable.length ? v.seekable.start(0) : NaN;
        const first = segments(pl.text, this.variant)[0];
        const pts = first ? tsPts(await this.get.bytes(first, PTS_BYTES)) : null;
        if (pts === null || !isFinite(at)) return;
        const off = pts - at;
        if (prev !== null && Math.abs(off - prev) < 0.3) { this.offset = off; return; }
        prev = off;
      } catch { return; }
    }
  }

  private async poll(): Promise<void> {
    if (this.polling) return;              // a slow server: the last round is still running
    this.polling = true;
    try {
      const pl = await this.get.text(this.for.uri);
      for (const seg of segments(pl.text, this.for.uri).slice(-6)) {
        if (this.stopped || this.seen.has(seg)) continue;
        const cues = parseVtt((await this.get.text(seg)).text);
        this.seen.add(seg);                // only once it is here: a failed one is asked for again
        this.cues.push(...cues);
      }
      // Bounded memory: keep the last ~40 segments' worth.
      if (this.cues.length > 400) this.cues = this.cues.slice(-200);
      if (this.seen.size > 60) this.seen = new Set([...this.seen].slice(-30));
    } catch { /* next poll retries */ } finally { this.polling = false; }
  }

  private tick(): void {
    if (this.offset === null) return;
    const { text, ms } = activeAt(this.cues, this.video.currentTime + this.offset);
    if (text === this.shown) return;
    this.shown = text;
    this.emit(ms, text);
  }
}
