import { test } from 'node:test';
import assert from 'node:assert/strict';
import { HlsSubs, activeAt, parseVtt } from './hlssubs.ts';
import { parseMaster, segments } from './hls.ts';
import { tsPts } from './ts.ts';

// A made-up channel.
const MASTER = `#EXTM3U
#EXT-X-MEDIA:TYPE=SUBTITLES,GROUP-ID="subs",NAME="Subtitles 1",AUTOSELECT=YES,LANGUAGE="eng",URI="text/1.m3u8"
#EXT-X-STREAM-INF:BANDWIDTH=1000000,SUBTITLES="subs",RESOLUTION=640x360
video/360.m3u8
#EXT-X-STREAM-INF:BANDWIDTH=2000000,SUBTITLES="subs",RESOLUTION=854x480
video/480.m3u8`;
const VTT = `WEBVTT
X-TIMESTAMP-MAP=MPEGTS:0,LOCAL:00:00:00.000

01:00:10.000 --> 01:00:12.000 line:-1 align:center
First line
second line

01:00:12.000 --> 01:00:15.000 line:-1 align:center
<i>Next</i> cue
`;

/** One TS packet starting a PES with the given PTS (seconds). */
function tsPacket(seconds: number): Uint8Array {
  const b = new Uint8Array(188).fill(0xff);
  const v = Math.round(seconds * 90000);
  b.set([0x47, 0x41, 0x00, 0x10, 0, 0, 1, 0xe0, 0, 0, 0x80, 0x80, 5]);
  b[13] = 0x21 | (Math.floor(v / 2 ** 30) & 7) << 1;
  b[14] = (v >> 22) & 0xff; b[15] = ((v >> 14) & 0xfe) | 1; b[16] = (v >> 7) & 0xff; b[17] = ((v << 1) & 0xfe) | 1;
  return b;
}

test('HLS subtitles: renditions and the first variant from a master playlist', () => {
  const r = parseMaster(MASTER, 'https://cdn.example/channel/index.m3u8');
  assert.deepEqual(r.subs, [{ lang: 'eng', name: 'Subtitles 1', uri: 'https://cdn.example/channel/text/1.m3u8' }]);
  assert.equal(r.variants[0].uri, 'https://cdn.example/channel/video/360.m3u8');
  assert.deepEqual(parseMaster('#EXTM3U\n#EXTINF:6,\na.ts', 'http://h/x.m3u8').subs, []);
  assert.deepEqual(segments('#EXTM3U\n#EXTINF:6.000,\nhttps://h/a.webvtt\n#EXTINF:6.000,\nb.webvtt', 'https://h/p/m.m3u8'), ['https://h/a.webvtt', 'https://h/p/b.webvtt']);
});

test('HLS subtitles: WebVTT cues in stream time, plain text', () => {
  const c = parseVtt(VTT);
  assert.equal(c.length, 2);
  assert.equal(c[0].start.toFixed(3), '3610.000');
  assert.equal(c[0].text, 'First line\nsecond line');
  assert.equal(c[1].text, 'Next cue');
  const shifted = parseVtt('WEBVTT\nX-TIMESTAMP-MAP=MPEGTS:900000,LOCAL:00:00:00.000\n\n00:00:01.000 --> 00:00:02.000\nhi\n');
  assert.equal(shifted[0].start, 11, 'MPEGTS 900000 = 10 s');
});

test('HLS subtitles: PTS from an MPEG-TS packet, and cue lookup across PTS rollover', () => {
  assert.equal(tsPts(tsPacket(3600.000))?.toFixed(3), '3600.000');
  assert.equal(tsPts(tsPacket(95000))?.toFixed(3), '95000.000', 'uses the 33rd bit');
  assert.equal(tsPts(new Uint8Array(188)), null);
  const cues = parseVtt(VTT);
  assert.deepEqual(activeAt(cues, 3611), { text: 'First line\nsecond line', ms: 1000 });
  assert.equal(activeAt(cues, 3620).text, '');
  const wrap = 2 ** 33 / 90000;
  assert.equal(activeAt([{ start: wrap - 0.5, end: 0.5, text: 'x' }], 0.1).text, 'x');
});

test('HLS subtitles: a cue shows at the matching picture time (seekable.start ↔ first segment PTS)', async () => {
  // The first segment is at 3600 s of stream time and 100 s of picture time: 3500 s apart.
  const files: Record<string, string | Uint8Array> = {
    'https://h/v.m3u8': '#EXTM3U\n#EXTINF:6,\nhttps://h/v1.ts\n',
    'https://h/v1.ts': tsPacket(3600.000),
    'https://h/s.m3u8': '#EXTM3U\n#EXTINF:6,\nhttps://h/s1.webvtt\n',
    'https://h/s1.webvtt': VTT,
  };
  const get = { text: async (url: string) => ({ url, text: files[url] as string }), bytes: async (url: string) => files[url] as Uint8Array };
  const video = { currentTime: 3611 - 3500, duration: Infinity, seekable: { length: 1, start: () => 100 } } as unknown as HTMLVideoElement;
  const shown: [number, string][] = [];
  const r = new HlsSubs(video, { lang: 'eng', name: 'Subtitles 1', uri: 'https://h/s.m3u8' }, 'https://h/v.m3u8', (ms, t) => shown.push([ms, t]), get);
  r.start();
  await new Promise((ok) => setTimeout(ok, 450));
  r.stop();
  assert.equal(shown[0][1], 'First line\nsecond line');
  assert.deepEqual(shown[shown.length - 1], [0, ''], 'stop clears the text');
});

test('audio languages from the stream table (PMT), in table order', async () => {
  const { tsAudioLangs } = await import('./ts.ts');
  // PAT → PMT pid 0x100; PMT: video (0x1b), AAC eng, AAC spa, AC-3 (private 0x06 + 0x6a) without language.
  const pkt = (pid: number, section: number[]) => { const b = new Uint8Array(188).fill(0xff); b.set([0x47, 0x40 | (pid >> 8), pid & 0xff, 0x10, 0, ...section]); return b; };
  const pat = [0x00, 0xb0, 13, 0, 1, 0xc1, 0, 0, 0, 1, 0xe1, 0x00, 0, 0, 0, 0];
  const lang = (l: string) => [0x0a, 4, ...[...l].map((c) => c.charCodeAt(0)), 0];
  const es = (type: number, pid: number, desc: number[]) => [type, 0xe0 | (pid >> 8), pid & 0xff, 0xf0, desc.length, ...desc];
  const body = [...es(0x1b, 0x101, []), ...es(0x0f, 0x102, lang('eng')), ...es(0x0f, 0x103, lang('spa')), ...es(0x06, 0x104, [0x6a, 1, 0])];
  const pmt = [0x02, 0xb0, 9 + body.length + 4, 0, 1, 0xc1, 0, 0, 0xe1, 0x01, 0xf0, 0, ...body, 0, 0, 0, 0];
  const b = new Uint8Array(376); b.set(pkt(0, pat), 0); b.set(pkt(0x100, pmt), 188);
  assert.deepEqual(tsAudioLangs(b), ['eng', 'spa', '']);
  assert.equal(tsAudioLangs(new Uint8Array(188)), null);
});

test('HLS subtitles: a piece that failed to load is asked for again, and rounds never overlap', async () => {
  let fail = true, segment = 0, playlists = 0;
  const get = {
    text: async (url: string) => {
      if (/m3u8$/.test(url)) { playlists++; return { url, text: '#EXTM3U\n#EXTINF:6,\nhttps://h/s1.webvtt\n' }; }
      segment++;
      if (fail) throw new Error('network');
      return { url, text: VTT };
    },
    bytes: async () => new Uint8Array(),
  };
  const r = new HlsSubs({} as HTMLVideoElement, { lang: '', name: '', uri: 'https://h/s.m3u8' }, '', () => {}, get) as unknown as { poll(): Promise<void>; cues: unknown[] };
  await r.poll();
  assert.equal(r.cues.length, 0);
  fail = false;
  await Promise.all([r.poll(), r.poll()]);
  assert.equal(r.cues.length, 2);
  assert.deepEqual([segment, playlists], [2, 2], 'the second round waited its turn');
  await r.poll();
  assert.equal(segment, 2, 'and what is here is not loaded twice');
});
