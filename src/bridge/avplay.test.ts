import { test } from 'node:test';
import assert from 'node:assert/strict';
import { bitrateRange, liveWindow, mediaErrorName, pickVariant, releaseHold, stalled, STALL_CONFIRM_MS } from './avplay.ts';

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

test('liveWindow never reports an infinite window (regression: getDuration returned Infinity)', () => {
  assert.equal(liveWindow(ranges([0, Infinity])), '');
});

test('a webOS segment-boundary blip is not a stall; a frozen playhead is (regression: false TS advice)', () => {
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
  assert.equal(pickVariant(MASTER, 'http://host/live/master.m3u8', 700000, 3000000), 'http://host/live/mid/index.m3u8');
  assert.equal(pickVariant(MASTER, 'http://host/live/master.m3u8', 0, 900000), 'http://host/live/low/index.m3u8');
  assert.equal(pickVariant(MASTER, 'http://host/live/master.m3u8', 5000000, 9000000), 'https://cdn.example/hd/index.m3u8');
  assert.equal(pickVariant(MASTER, 'http://h/m.m3u8', 1, 2), 'http://h/low/index.m3u8', 'nothing fits: the lowest');
});

test('no variant switching when it could lose the sound or there is nothing to choose', () => {
  assert.equal(pickVariant('#EXTM3U\n#EXTINF:10,\nseg1.ts', 'http://h/a.m3u8', 0, 1e9), null, 'media playlist, not master');
  assert.equal(pickVariant('#EXTM3U\n#EXT-X-STREAM-INF:BANDWIDTH=1,AUDIO="aac"\nv.m3u8\n#EXT-X-STREAM-INF:BANDWIDTH=2,AUDIO="aac"\nw.m3u8', 'http://h/a.m3u8', 0, 9), null, 'separate audio');
  assert.equal(pickVariant('#EXTM3U\n#EXT-X-STREAM-INF:BANDWIDTH=1\nv.m3u8', 'http://h/a.m3u8', 0, 9), null, 'single variant');
  assert.equal(pickVariant('#EXTM3U\n#EXT-X-MEDIA:TYPE=SUBTITLES,GROUP-ID="subs",URI="t/mono.m3u8"\n#EXT-X-STREAM-INF:BANDWIDTH=1,SUBTITLES="subs"\nv.m3u8\n#EXT-X-STREAM-INF:BANDWIDTH=2,SUBTITLES="subs"\nw.m3u8', 'http://h/a.m3u8', 0, 9), null, 'separate subtitles (regression: single variant was picked over them)');
});
