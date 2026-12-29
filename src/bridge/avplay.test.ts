import { mock, test } from 'node:test';
import assert from 'node:assert/strict';
import { parseMaster, pickVariant } from './hls.ts';
import { AVPlay, bitrateRange, liveWindow, mediaErrorName, releaseHold, stalled, STALL_CONFIRM_MS } from './avplay.ts';

const ranges = (...r: [number, number][]) => ({ length: r.length, start: (i: number) => r[i][0], end: (i: number) => r[i][1] });

test('mediaErrorName maps HTML media errors to the AVPlay names AquaPlay translates', () => {
  assert.equal(mediaErrorName(2, 'http://host/a.ts'), 'PLAYER_ERROR_CONNECTION_FAILED');
  assert.equal(mediaErrorName(3, 'http://host/a.ts'), 'PLAYER_ERROR_NOT_SUPPORTED_FORMAT');
  assert.equal(mediaErrorName(4, 'https://host/a.m3u8'), 'PLAYER_ERROR_NOT_SUPPORTED_FORMAT');
  assert.equal(mediaErrorName(undefined, 'http://host/a'), 'PLAYER_ERROR_NETWORK_ERROR');
  assert.equal(mediaErrorName(2, 'host/a.ts'), 'PLAYER_ERROR_INVALID_URI');
});

test('liveWindow gives AVPlay GET_LIVE_DURATION "start|end" in ms', () => {
  assert.equal(liveWindow(ranges([10, 70.5])), '10000|70500');
  assert.equal(liveWindow(ranges([0, 30], [40, 90])), '0|90000');
  assert.equal(liveWindow(ranges()), '');
  assert.equal(liveWindow(ranges([5, 5])), '');
});

test('liveWindow never reports an infinite window', () => {
  assert.equal(liveWindow(ranges([0, Infinity])), '');
});

test('a webOS segment-boundary blip is not a stall; a frozen playhead is', () => {
  assert.equal(stalled(10, 10.6), false);
  assert.equal(stalled(10, 10.01), true);
  assert.ok(STALL_CONFIRM_MS >= 500 && STALL_CONFIRM_MS <= 1500);
});

test("AquaPlay's buffer setting: hold until enough is buffered, never forever", () => {
  const h = { ahead: 3, target: 8, heldMs: 2000, sinceGrowthMs: 500, atEnd: false };
  assert.equal(releaseHold(h), false, 'keep refilling');
  assert.equal(releaseHold({ ...h, ahead: 8.2 }), true, 'enough buffered');
  assert.equal(releaseHold({ ...h, sinceGrowthMs: 10000 }), true, 'the server stopped sending: play what we have');
  assert.equal(releaseHold({ ...h, heldMs: 24000 }), true, 'never wait longer than about 3 s per target second');
  assert.equal(releaseHold({ ...h, atEnd: true }), true, 'end of a film: nothing more will come');
  assert.equal(releaseHold({ ...h, heldMs: 8600, capMs: 8500 }), true, "stops before AquaPlay's 10 s freeze reload");
});

const MASTER = `#EXTM3U
#EXT-X-STREAM-INF:BANDWIDTH=800000,RESOLUTION=640x360
low/index.m3u8
#EXT-X-STREAM-INF:BANDWIDTH=2500000,RESOLUTION=1280x720
mid/index.m3u8
#EXT-X-STREAM-INF:BANDWIDTH=6000000,RESOLUTION=1920x1080
https://cdn.example/hd/index.m3u8`;

test("AquaPlay's quality limit picks the best variant inside the range", () => {
  assert.deepEqual(bitrateRange('BITRATES=700000~3000000|STARTBITRATE=LOWEST'), [700000, 3000000]);
  assert.equal(bitrateRange('STARTBITRATE=LOWEST|SKIPBITRATE=LOWEST'), null);
  assert.equal(pickVariant(parseMaster(MASTER, 'http://host/live/master.m3u8'), 700000, 3000000), 'http://host/live/mid/index.m3u8');
  assert.equal(pickVariant(parseMaster(MASTER, 'http://host/live/master.m3u8'), 0, 900000), 'http://host/live/low/index.m3u8');
  assert.equal(pickVariant(parseMaster(MASTER, 'http://host/live/master.m3u8'), 5000000, 9000000), 'https://cdn.example/hd/index.m3u8');
  assert.equal(pickVariant(parseMaster(MASTER, 'http://h/m.m3u8'), 1, 2), 'http://h/low/index.m3u8', 'nothing fits: the lowest');
});

test('no variant switching when it could lose the sound or there is nothing to choose', () => {
  assert.equal(pickVariant(parseMaster('#EXTM3U\n#EXTINF:10,\nseg1.ts', 'http://h/a.m3u8'), 0, 1e9), null, 'media playlist, not master');
  assert.equal(pickVariant(parseMaster('#EXTM3U\n#EXT-X-STREAM-INF:BANDWIDTH=1,AUDIO="aac"\nv.m3u8\n#EXT-X-STREAM-INF:BANDWIDTH=2,AUDIO="aac"\nw.m3u8', 'http://h/a.m3u8'), 0, 9), null, 'separate audio');
  assert.equal(pickVariant(parseMaster('#EXTM3U\n#EXT-X-STREAM-INF:BANDWIDTH=1\nv.m3u8', 'http://h/a.m3u8'), 0, 9), null, 'single variant');
  assert.equal(pickVariant(parseMaster('#EXTM3U\n#EXT-X-MEDIA:TYPE=SUBTITLES,GROUP-ID="subs",URI="t/mono.m3u8"\n#EXT-X-STREAM-INF:BANDWIDTH=1,SUBTITLES="subs"\nv.m3u8\n#EXT-X-STREAM-INF:BANDWIDTH=2,SUBTITLES="subs"\nw.m3u8', 'http://h/a.m3u8'), 0, 9), null, 'separate subtitles');
});

/** A <video> that only counts: listeners, plays and pauses. */
function fakeVideo() {
  const on = new Map<string, Set<(e?: unknown) => void>>(), set = (t: string) => on.get(t) || on.set(t, new Set()).get(t)!;
  const v = { style: {}, isConnected: true, currentTime: 0, paused: true, duration: Infinity, playbackRate: 1, ahead: 0, src: '',
    buffered: { get length() { return v.ahead ? 1 : 0; }, start: () => 0, end: () => v.currentTime + v.ahead }, seekable: { length: 0 }, textTracks: { length: 0, addEventListener() {} },
    addEventListener: (t: string, f: () => void) => set(t).add(f), removeEventListener: (t: string, f: () => void) => set(t).delete(f), setAttribute() {}, getAttribute: () => v.src, removeAttribute() { v.src = ''; },
    load() {}, pause() { v.paused = true; }, play() { v.paused = false; return Promise.resolve(); }, fire: (t: string) => [...set(t)].forEach((f) => f()), count: (t: string) => set(t).size };
  return v;
}
function withPlayer(run: (p: AVPlay, v: ReturnType<typeof fakeVideo>, events: string[]) => void): void {
  const v = fakeVideo(), g = globalThis as { document?: unknown }, before = g.document, events: string[] = [];
  g.document = { createElement: () => v };
  mock.timers.enable({ apis: ['setInterval', 'setTimeout', 'Date'] });
  try {
    const p = new AVPlay(() => ({ appendChild() {} }) as never);
    p.open('http://h/1.ts');
    p.setListener({ onbufferingstart: () => events.push('start'), onbufferingcomplete: () => events.push('complete') });
    run(p, v, events);
  } finally { mock.timers.reset(); g.document = before; }
}

test('changing channels quickly leaves no listeners of the skipped ones behind', () => withPlayer((p, v) => {
  const kept = v.count('loadedmetadata'), errors = v.count('error');
  for (let i = 0; i < 20; i++) { p.open(`http://h/${i}.ts`); p.prepareAsync(); }
  assert.equal(v.count('loadedmetadata'), kept + 1); assert.equal(v.count('error'), errors + 1);
  p.stop();
  assert.equal(v.count('loadedmetadata'), kept); assert.equal(v.count('error'), errors);
}));

test('buffering is shown until the refill is done, whatever the clock says meanwhile', () => withPlayer((p, v, events) => {
  p.prepareAsync(); v.fire('loadedmetadata');
  assert.equal(p.getState(), 'READY');
  p.play();
  assert.equal(v.paused, true, 'held');
  v.currentTime = 1; v.fire('timeupdate');
  assert.deepEqual(events, ['start'], 'still buffering');
  v.ahead = 9; mock.timers.tick(300);
  assert.equal(v.paused, false, 'released');
  v.fire('playing');
  assert.deepEqual(events, ['start', 'complete']);
}));

test('closing ends a refill, so the next channel starts its own; speed goes back to normal', () => withPlayer((p, v) => {
  p.prepareAsync(); v.fire('loadedmetadata'); p.play(); p.setSpeed(2);
  p.close(); p.open('http://h/2.ts'); p.prepareAsync(); v.fire('loadedmetadata'); p.play();
  v.ahead = 9; mock.timers.tick(300);
  assert.equal(v.paused, false); assert.equal(v.playbackRate, 1);
}));
