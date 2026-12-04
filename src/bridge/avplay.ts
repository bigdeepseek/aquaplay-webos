// Samsung's webapis.avplay contract, implemented on webOS's native <video>.
// webOS hands <video> to its hardware media pipeline (HLS, MPEG-TS, MP4, MKV,
// HEVC, AC-3/E-AC-3 and so on), so it plays what AVPlay plays on a Samsung set.
// AquaPlay places the picture with setDisplayRect and renders subtitles itself
// from onsubtitlechange, exactly as on Tizen.

import { HlsSubs, segments, subRenditions, type SubRendition } from './hlssubs.ts';
import { tsAudioLangs } from './ts.ts';

export type AVState = 'NONE' | 'IDLE' | 'READY' | 'PLAYING' | 'PAUSED';

export interface AVListener {
  onbufferingstart?(): void;
  onbufferingprogress?(percent: number): void;
  onbufferingcomplete?(): void;
  oncurrentplaytime?(ms: number): void;
  onstreamcompleted?(): void;
  onevent?(type: string, data: string): void;
  onerror?(type: string): void;
  onsubtitlechange?(duration: number, text: string, type: number, attrs: unknown[]): void;
  ondrmevent?(type: string, data: unknown): void;
}

interface TrackInfo { index: number; type: 'VIDEO' | 'AUDIO' | 'TEXT'; extra_info: string }

// Subsets of the HTML media track APIs (not in every TS DOM lib).
interface MediaTrack { enabled?: boolean; selected?: boolean; language: string; label: string; kind: string; id: string }
interface TrackList { length: number; [i: number]: MediaTrack }

/** TEXT track indices from here on are HLS subtitle renditions read by the bridge (hlssubs.ts). */
export const HLS_SUB_BASE = 100;
const TIME_TICK_MS = 500; // AVPlay reports play time about twice a second
// webOS fires 'waiting' for a moment at HLS segment boundaries while the picture
// keeps going. AVPlay only reports real rebuffering, and AquaPlay counts these
// events as stalls (they drive its "switch to MPEG-TS?" advice), so a 'waiting'
// becomes onbufferingstart only if playback has not moved for this long.
export const STALL_CONFIRM_MS = 800;

/**
 * AVPlay's buffering params ("start after N s, resume after M s"), which AquaPlay's buffer setting drives.
 * webOS resumes on the first scrap of data, so a slow server stutters forever; holding until enough is
 * buffered (measured: webOS keeps downloading while paused) turns that into longer smooth stretches.
 */
export interface HoldState { ahead: number; target: number; heldMs: number; sinceGrowthMs: number; atEnd: boolean; capMs?: number }
/** capMs: stay under AquaPlay's own freeze-reload limit, or it would reload the channel mid-refill. */
export function releaseHold(h: HoldState): boolean {
  const cap = h.capMs !== undefined ? h.capMs : Math.max(20000, h.target * 3000);
  return h.ahead >= h.target || h.atEnd || h.sinceGrowthMs >= 10000 || h.heldMs >= cap;
}

/** AquaPlay's ADAPTIVE_INFO "BITRATES=min~max|..." parsed to [min, max] in bit/s, or null. */
export function bitrateRange(info: string | undefined): [number, number] | null {
  const m = /BITRATES=(\d+)~(\d+)/.exec(String(info || ''));
  return m ? [Number(m[1]), Number(m[2])] : null;
}

/**
 * From an HLS master playlist, the best variant inside [min, max] (or the lowest one if none fits),
 * as an absolute URL. null when this is not a master playlist, or when variants carry separate
 * audio or subtitle renditions (playing one variant alone would lose the sound or the subtitles).
 */
export function pickVariant(master: string, base: string, min: number, max: number): string | null {
  if (!/#EXT-X-STREAM-INF/.test(master)) return null;
  const lines = master.split(/\r?\n/);
  const vars: { bw: number; uri: string }[] = [];
  for (let i = 0; i < lines.length; i++) {
    const l = lines[i];
    if (l.indexOf('#EXT-X-STREAM-INF') !== 0) continue;
    if (/(AUDIO|SUBTITLES)="/.test(l)) return null;   // separate audio or subtitle renditions: keep the master
    const bw = Number((/[:,]BANDWIDTH=(\d+)/.exec(l) || [])[1]);
    let j = i + 1;
    while (j < lines.length && (!lines[j].trim() || lines[j].charAt(0) === '#')) j++;
    if (bw && lines[j]) vars.push({ bw, uri: lines[j].trim() });
  }
  if (vars.length < 2) return null;              // one quality: nothing to choose
  vars.sort((a, b) => a.bw - b.bw);
  const fit = vars.filter((x) => x.bw >= min && x.bw <= max);
  const pick = fit.length ? fit[fit.length - 1] : vars[0];
  try { return new URL(pick.uri, base).toString(); } catch { return null; }
}

/** True when the playhead has not advanced (allowing for clock jitter). */
export function stalled(before: number, after: number): boolean { return after - before < 0.05; }

export function mediaErrorName(code: number | undefined, src: string): string {
  if (!/^(https?|rtsp|rtmp|udp|file):/i.test(src)) return 'PLAYER_ERROR_INVALID_URI';
  switch (code) {
    case 2: return 'PLAYER_ERROR_CONNECTION_FAILED';      // MEDIA_ERR_NETWORK
    case 3: return 'PLAYER_ERROR_NOT_SUPPORTED_FORMAT';   // MEDIA_ERR_DECODE
    case 4: return 'PLAYER_ERROR_NOT_SUPPORTED_FORMAT';   // MEDIA_ERR_SRC_NOT_SUPPORTED
    default: return 'PLAYER_ERROR_NETWORK_ERROR';
  }
}

/** "start|end" in ms for a live/DVR stream, the shape AVPlay's GET_LIVE_DURATION returns. */
export function liveWindow(seekable: { length: number; start(i: number): number; end(i: number): number }): string {
  if (!seekable.length) return '';
  const s = seekable.start(0), e = seekable.end(seekable.length - 1);
  return isFinite(s) && isFinite(e) && e > s ? `${Math.round(s * 1000)}|${Math.round(e * 1000)}` : '';
}

export class AVPlay {
  private state: AVState = 'NONE';
  private video: HTMLVideoElement | null = null;
  private url = '';
  private listener: AVListener = {};
  private rect: [number, number, number, number] = [0, 0, 1920, 1080];
  private fit: 'fill' | 'contain' = 'contain';
  private props: Record<string, string> = {};
  private silentSubs = false;
  private buffering = false;
  private lastTick = 0;
  private session = 0;
  private speed = 1;
  private subTrack = -1;
  // HLS subtitle renditions webOS hides; offered as TEXT tracks from HLS_SUB_BASE on.
  private hlsSubs: SubRendition[] = [];
  private hlsVariant = '';
  private hlsReader: HlsSubs | null = null;
  // Audio languages from the stream's own table, when webOS reports several tracks without them.
  private audioLangs: string[] = [];
  private stallTimer: ReturnType<typeof setTimeout> | null = null;
  private bufForPlay = 4;      // AquaPlay "auto" defaults; set through setBufferingParam
  private bufForResume = 8;
  private hold: ReturnType<typeof setInterval> | null = null;

  private readonly host: () => HTMLElement;
  private readonly holdCapMs: () => number | undefined;
  constructor(host: () => HTMLElement, holdCapMs: () => number | undefined = () => undefined) { this.host = host; this.holdCapMs = holdCapMs; }

  // ---- lifecycle -------------------------------------------------------
  open(url: string): void {
    if (this.state !== 'NONE') this.close();
    this.url = String(url);
    this.ensureVideo();
    this.state = 'IDLE';
  }

  setListener(l: AVListener): void { this.listener = l || {}; }

  prepareAsync(ok?: () => void, fail?: (e: { name: string; message: string }) => void): void {
    const v = this.ensureVideo();
    const id = ++this.session;
    let settled = false;
    const done = (err?: string) => {
      if (settled || id !== this.session) return;
      settled = true;
      v.removeEventListener('loadedmetadata', onMeta);
      v.removeEventListener('error', onErr);
      if (err) { this.state = 'IDLE'; fail?.({ name: err, message: err }); }
      else { this.state = 'READY'; ok?.(); }
    };
    // Ready when the picture's metadata is in and, for HLS, the master playlist was read (in parallel).
    const isHls = /\.m3u8?(\?|$)/i.test(this.url);
    let meta = false, master = !isHls;
    const finish = () => { if (meta && master) done(); };
    const onMeta = () => { meta = true; finish(); };
    const onErr = () => done(mediaErrorName(v.error?.code, this.url));
    this.stopHlsSubs(); this.hlsSubs = []; this.hlsVariant = ''; this.audioLangs = [];
    v.addEventListener('loadedmetadata', onMeta);
    v.addEventListener('error', onErr);
    this.setBuffering(true);
    v.autoplay = false;
    const load = (src: string) => { if (id !== this.session) return; v.src = src; v.load(); };
    // AquaPlay's quality limit (per-channel quality, "Max quality"): webOS cannot be given a range,
    // so play the chosen variant of the master playlist directly. Any doubt: the normal URL.
    const range = bitrateRange(this.props.ADAPTIVE_INFO);
    if (!isHls) { load(this.url); return; }
    if (!range) load(this.url);
    const x = new XMLHttpRequest();
    x.open('GET', this.url, true);
    x.timeout = range ? 6000 : 3000;
    const read = (text: string) => {
      if (id !== this.session) return;
      const base = x.responseURL || this.url;
      if (range) load((text && pickVariant(text, base, range[0], range[1])) || this.url);
      if (text) ({ subs: this.hlsSubs, variant: this.hlsVariant } = subRenditions(text, base));
      master = true; finish();
    };
    x.onload = () => read(x.status >= 200 && x.status < 300 ? x.responseText : '');
    x.onerror = x.ontimeout = () => read('');
    x.send();
  }

  prepare(): void { // Synchronous on Tizen; webOS can only load asynchronously.
    this.prepareAsync();
    this.state = 'READY';
  }

  play(): void {
    const v = this.ensureVideo();
    const starting = this.state === 'READY';
    this.state = 'PLAYING';
    v.playbackRate = this.speed;
    if (starting && this.aheadOf(v) < this.bufForPlay) { this.holdUntil(this.bufForPlay); return; }
    this.resume(v);
  }

  pause(): void {
    this.clearHold();
    if (this.video) this.video.pause();
    if (this.state === 'PLAYING') this.state = 'PAUSED';
  }

  stop(): void {
    this.session++;
    this.clearStall();
    this.clearHold();
    this.stopHlsSubs();
    this.unload();
    if (this.state !== 'NONE') this.state = 'IDLE';
  }

  close(): void {
    this.session++;
    this.stopHlsSubs();
    this.unload();
    this.state = 'NONE';
    this.listener = {};
    this.props = {};
    this.subTrack = -1;
  }

  suspend(): void { if (this.video) this.video.pause(); }
  restore(): void { if (this.state === 'PLAYING' && this.video) void this.video.play().catch(() => {}); }

  getState(): AVState { return this.state; }
  getVersion(): string { return 'webOS-bridge'; }

  // ---- position --------------------------------------------------------
  getDuration(): number {
    const v = this.video;
    if (!v) return 0;
    if (isFinite(v.duration)) return Math.round(v.duration * 1000);
    const w = liveWindow(v.seekable);
    return w ? Number(w.split('|')[1]) : 0;
  }

  getCurrentTime(): number { return this.video ? Math.round(this.video.currentTime * 1000) : 0; }

  seekTo(ms: number, ok?: () => void, fail?: (e: { name: string }) => void): void {
    const v = this.video;
    if (!v) { fail?.({ name: 'PLAYER_ERROR_SEEK_FAILED' }); return; }
    const onSeeked = () => { v.removeEventListener('seeked', onSeeked); ok?.(); };
    v.addEventListener('seeked', onSeeked);
    try { v.currentTime = Math.max(0, ms) / 1000; }
    catch { v.removeEventListener('seeked', onSeeked); fail?.({ name: 'PLAYER_ERROR_SEEK_FAILED' }); }
  }
  jumpForward(ms: number, ok?: () => void, fail?: (e: { name: string }) => void): void { this.seekTo(this.getCurrentTime() + ms, ok, fail); }
  jumpBackward(ms: number, ok?: () => void, fail?: (e: { name: string }) => void): void { this.seekTo(this.getCurrentTime() - ms, ok, fail); }

  setSpeed(rate: number): void { this.speed = Number(rate) || 1; if (this.video) this.video.playbackRate = this.speed; }

  // ---- display ---------------------------------------------------------
  setDisplayRect(x: number, y: number, w: number, h: number): void {
    this.rect = [x, y, w, h];
    this.applyRect();
  }

  setDisplayMethod(mode: string): void {
    // AquaPlay asks for FULL_SCREEN and sizes the rect to the picture itself.
    this.fit = mode === 'PLAYER_DISPLAY_MODE_FULL_SCREEN' ? 'fill' : 'contain';
    if (this.video) this.video.style.objectFit = this.fit;
  }

  setVideoStillMode(): void {}
  setSubtitlePosition(): void {}
  setTimeoutForBuffering(): void {}
  setBufferingParam(option: string, unit: string, amount: number): void {
    const secs = /SECOND/.test(String(unit)) ? Number(amount) : Number(amount) / 1000;
    if (!(secs > 0)) return;
    const v = Math.min(30, Math.max(0.5, secs));
    if (option === 'PLAYER_BUFFER_FOR_PLAY') this.bufForPlay = v;
    else if (option === 'PLAYER_BUFFER_FOR_RESUME') this.bufForResume = v;
  }
  setDrm(): void { throw new Error('PLAYER_ERROR_NOT_SUPPORTED_FORMAT'); }

  // ---- streaming properties ---------------------------------------------
  setStreamingProperty(key: string, value: string): void { this.props[key] = String(value); }

  getStreamingProperty(key: string): string {
    const v = this.video;
    if (key === 'GET_LIVE_DURATION') return v && !isFinite(v.duration) ? liveWindow(v.seekable) : '';
    if (key === 'IS_LIVE') return v && !isFinite(v.duration) ? '1' : '0';
    return this.props[key] || '';
  }

  // ---- tracks ------------------------------------------------------------
  getTotalTrackInfo(): TrackInfo[] {
    const v = this.video;
    if (!v) return [];
    const out: TrackInfo[] = [];
    if (v.videoWidth) out.push({ index: 0, type: 'VIDEO', extra_info: JSON.stringify({ fourCC: '', Width: v.videoWidth, Height: v.videoHeight, Bit_rate: 0 }) });
    const audio = this.audioTracks();
    for (let i = 0; i < audio.length; i++) {
      out.push({ index: i, type: 'AUDIO', extra_info: JSON.stringify({ language: audio[i].language || this.audioLangs[i] || '', track_name: audio[i].label || '', fourCC: '', channels: 0 }) });
    }
    const text = v.textTracks;
    for (let i = 0; i < text.length; i++) {
      const t = text[i];
      if (t.kind === 'metadata') continue;
      out.push({ index: i, type: 'TEXT', extra_info: JSON.stringify({ track_num: i, track_lang: t.language || '', track_name: t.label || '', subtitle_type: t.kind }) });
    }
    if (!isFinite(v.duration)) this.hlsSubs.forEach((s, i) => out.push({ index: HLS_SUB_BASE + i, type: 'TEXT', extra_info: JSON.stringify({ track_num: HLS_SUB_BASE + i, track_lang: s.lang, track_name: s.name, subtitle_type: 'subtitles' }) }));
    return out;
  }

  getCurrentStreamInfo(): TrackInfo[] {
    const all = this.getTotalTrackInfo();
    const audio = this.audioTracks();
    let a = 0;
    for (let i = 0; i < audio.length; i++) if (audio[i].enabled) { a = i; break; }
    return all.filter((t) => t.type === 'VIDEO' || (t.type === 'AUDIO' && t.index === a) || (t.type === 'TEXT' && t.index === this.subTrack));
  }

  setSelectTrack(type: string, index: number): void {
    const v = this.video;
    if (!v) throw new Error('PLAYER_ERROR_INVALID_STATE');
    if (type === 'AUDIO') {
      const audio = this.audioTracks();
      if (!audio[index]) throw new Error('PLAYER_ERROR_INVALID_PARAMETER');
      for (let i = 0; i < audio.length; i++) audio[i].enabled = i === index;
    } else if (type === 'TEXT') {
      this.subTrack = index;
      this.applyTextTracks();
    }
  }

  setSilentSubtitle(silent: boolean): void {
    this.silentSubs = !!silent;
    this.applyTextTracks();
  }

  // ---- internals ------------------------------------------------------------
  private audioTracks(): TrackList {
    const v = this.video as (HTMLVideoElement & { audioTracks?: TrackList }) | null;
    return (v && v.audioTracks) || { length: 0 };
  }

  /** Several audio tracks and no languages from webOS: read them from the stream's PMT (MPEG-TS only). */
  private async labelAudio(session: number): Promise<void> {
    const audio = this.audioTracks();
    if (audio.length < 2 || Array.prototype.some.call(audio, (t: MediaTrack) => t.language)) return;
    try {
      let url = this.url;
      if (/\.m3u8?(\?|$)/i.test(url)) {
        url = this.hlsVariant || url;
        const pl = await (await fetch(url)).text();
        url = segments(pl, url).pop() || '';
        if (/\.m3u8?(\?|$)/i.test(url)) url = segments(await (await fetch(url)).text(), url).pop() || '';   // master without our parse
      }
      if (!url) return;
      const langs = tsAudioLangs(await headBytes(url, 18800));
      if (session === this.session && langs && langs.length === audio.length) this.audioLangs = langs;
    } catch { /* stays "Track N" */ }
  }

  private stopHlsSubs(): void {
    if (this.hlsReader) { this.hlsReader.stop(); this.hlsReader = null; }
  }

  private applyTextTracks(): void {
    const v = this.video;
    if (!v) return;
    // HLS renditions: read only while one is selected and shown.
    const sub = !this.silentSubs && this.subTrack >= HLS_SUB_BASE ? this.hlsSubs[this.subTrack - HLS_SUB_BASE] : undefined;
    if (!sub || this.hlsReader?.for !== sub) {
      this.stopHlsSubs();
      if (sub) { this.hlsReader = new HlsSubs(v, sub, this.hlsVariant, (ms, text) => this.listener.onsubtitlechange?.(ms, text, 0, [])); this.hlsReader.start(); }
    }
    for (let i = 0; i < v.textTracks.length; i++) {
      const t = v.textTracks[i];
      if (t.kind === 'metadata') continue;
      // 'hidden' keeps cues flowing without the browser drawing them; AquaPlay draws them.
      t.mode = !this.silentSubs && i === this.subTrack ? 'hidden' : 'disabled';
    }
  }

  private ensureVideo(): HTMLVideoElement {
    if (this.video && this.video.isConnected) return this.video;
    const v = document.createElement('video');
    v.id = 'webos-avplay';
    v.setAttribute('playsinline', '');
    v.preload = 'auto';
    v.style.cssText = 'position:absolute;background:#000;object-fit:' + this.fit;
    this.bind(v);
    this.host().appendChild(v);
    this.video = v;
    this.applyRect();
    return v;
  }

  private applyRect(): void {
    const v = this.video;
    if (!v) return;
    const [x, y, w, h] = this.rect;
    v.style.left = x + 'px'; v.style.top = y + 'px';
    v.style.width = w + 'px'; v.style.height = h + 'px';
  }

  private aheadOf(v: HTMLVideoElement): number {
    const b = v.buffered;
    for (let i = b.length - 1; i >= 0; i--) if (b.start(i) <= v.currentTime + 0.5) return Math.max(0, b.end(i) - v.currentTime);
    return 0;
  }

  private resume(v: HTMLVideoElement): void {
    const p = v.play();
    if (p && p.catch) p.catch(() => { /* surfaced through the 'error' event */ });
  }

  /** Paused internally (AquaPlay still sees PLAYING + buffering) until `target` seconds are buffered. */
  private holdUntil(target: number): void {
    const v = this.video;
    if (!v || this.hold) return;
    const session = this.session, started = Date.now(), capMs = this.holdCapMs();
    let best = this.aheadOf(v), grew = started;
    v.pause();
    this.setBuffering(true);
    this.hold = setInterval(() => {
      if (session !== this.session || this.state !== 'PLAYING') { this.clearHold(); return; }
      const ahead = this.aheadOf(v), now = Date.now();
      if (ahead > best + 0.1) { best = ahead; grew = now; }
      this.listener.onbufferingprogress?.(Math.min(99, Math.round((ahead / target) * 100)));
      const atEnd = isFinite(v.duration) && v.buffered.length > 0 && v.buffered.end(v.buffered.length - 1) >= v.duration - 0.5;
      if (releaseHold({ ahead, target, heldMs: now - started, sinceGrowthMs: now - grew, atEnd, capMs })) {
        this.clearHold();
        this.resume(v);
      }
    }, 250);
  }

  private clearHold(): void {
    if (this.hold) { clearInterval(this.hold); this.hold = null; }
  }

  private clearStall(): void {
    if (this.stallTimer) { clearTimeout(this.stallTimer); this.stallTimer = null; }
  }

  private unload(): void {
    const v = this.video;
    this.clearStall();
    this.setBuffering(false);
    if (!v) return;
    v.pause();
    v.removeAttribute('src');
    try { v.load(); } catch { /* releases the decoder */ }
  }

  private setBuffering(on: boolean): void {
    if (on === this.buffering) return;
    this.buffering = on;
    if (on) this.listener.onbufferingstart?.();
    else this.listener.onbufferingcomplete?.();
  }

  private bind(v: HTMLVideoElement): void {
    const live = () => this.state !== 'NONE' && this.state !== 'IDLE';
    v.addEventListener('waiting', () => {
      if (!live() || this.buffering || this.stallTimer) return;
      const at = v.currentTime, session = this.session;
      this.stallTimer = setTimeout(() => {
        this.stallTimer = null;
        if (session === this.session && live() && !v.paused && stalled(at, v.currentTime)) this.holdUntil(this.bufForResume);   // a real stall: refill first
      }, STALL_CONFIRM_MS);
    });
    v.addEventListener('playing', () => { this.clearStall(); if (live() && !this.hold) this.setBuffering(false); });
    v.addEventListener('canplay', () => {
      if (!live() && this.state !== 'IDLE') return;
      if (this.buffering) this.listener.onbufferingprogress?.(100);
      if (this.state === 'PAUSED' || this.state === 'READY') this.setBuffering(false);
    });
    v.addEventListener('progress', () => {
      if (!this.buffering || !v.buffered.length) return;
      const ahead = v.buffered.end(v.buffered.length - 1) - v.currentTime;
      this.listener.onbufferingprogress?.(Math.max(0, Math.min(99, Math.round((ahead / 4) * 100))));
    });
    let lastPos = 0;
    v.addEventListener('timeupdate', () => {
      if (this.state !== 'PLAYING') return;
      // webOS does not always fire 'playing' after a stall; moving time ends it.
      if (!stalled(lastPos, v.currentTime)) { this.clearStall(); if (this.buffering) this.setBuffering(false); }
      lastPos = v.currentTime;
      const now = Date.now();
      if (now - this.lastTick < TIME_TICK_MS) return;
      this.lastTick = now;
      this.listener.oncurrentplaytime?.(this.getCurrentTime());
    });
    v.addEventListener('loadedmetadata', () => { const s = this.session; setTimeout(() => void this.labelAudio(s), 1500); });
    v.addEventListener('ended', () => { if (live()) this.listener.onstreamcompleted?.(); });
    v.addEventListener('error', () => {
      // Errors before READY go to prepareAsync's callback; after that to onerror, as on Tizen.
      if (!live() || !v.getAttribute('src')) return;
      this.setBuffering(false);
      this.listener.onerror?.(mediaErrorName(v.error?.code, this.url));
    });
    v.addEventListener('resize', () => this.listener.onevent?.('PLAYER_MSG_RESOLUTION_CHANGED', `${v.videoWidth}x${v.videoHeight}`));
    v.textTracks.addEventListener('addtrack', (e: Event) => {
      const t = (e as TrackEvent).track as TextTrack | null;
      if (!t) return;
      t.mode = 'disabled';
      t.addEventListener('cuechange', () => {
        if (this.silentSubs || t.mode !== 'hidden') return;
        const cues = t.activeCues;
        const cue = cues && cues.length ? (cues[0] as VTTCue) : null;
        const text = cue ? Array.prototype.map.call(cues, (c: VTTCue) => c.text).join('\n') : '';
        const dur = cue ? Math.max(0, Math.round((cue.endTime - v.currentTime) * 1000)) : 0;
        this.listener.onsubtitlechange?.(dur, text, 0, []);
      });
      this.applyTextTracks();
    });
  }
}

/** The first `n` bytes of a URL, then the download stops (safe on endless live MPEG-TS). */
async function headBytes(url: string, n: number): Promise<Uint8Array> {
  const ctl = new AbortController();
  const timer = setTimeout(() => ctl.abort(), 8000);
  const out = new Uint8Array(n);
  let got = 0;
  try {
    const res = await fetch(url, { signal: ctl.signal });
    const r = res.body!.getReader();
    while (got < n) {
      const { done, value } = await r.read();
      if (done) break;
      const take = Math.min(value.length, n - got);
      out.set(value.subarray(0, take), got); got += take;
    }
    ctl.abort();
  } finally { clearTimeout(timer); }
  return out.subarray(0, got);
}
