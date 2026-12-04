import { test } from 'node:test';
import assert from 'node:assert/strict';
import { HlsSubs, activeAt, parseVtt, segments, subRenditions, type Get } from './hlssubs.ts';
import { tsPts } from './ts.ts';

// Playlist shapes as real channels serve them.
const MASTER = `#EXTM3U
#EXT-X-MEDIA:TYPE=SUBTITLES,GROUP-ID="subs",NAME="deu t1",AUTOSELECT=YES,LANGUAGE="deu",URI="tracks-t1/mono.m3u8"
#EXT-X-STREAM-INF:BANDWIDTH=1120000,SUBTITLES="subs",RESOLUTION=640x360
tracks-v5a1/mono.m3u8
#EXT-X-STREAM-INF:BANDWIDTH=1490000,SUBTITLES="subs",RESOLUTION=854x480
tracks-v4a1/mono.m3u8`;
const VTT = `WEBVTT
X-TIMESTAMP-MAP=MPEGTS:0,LOCAL:00:00:00.000

01:06:54.037 --> 01:06:55.197 line:-1 align:center
MUSIK SPIELT:
Ein Lied erklingt leise,

01:06:55.197 --> 01:06:58.317 line:-1 align:center
<i>Zum Schluss</i> sage ich,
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
  const r = subRenditions(MASTER, 'https://cdn.example/ch-hd/index.m3u8');
  assert.deepEqual(r.subs, [{ lang: 'deu', name: 'deu t1', uri: 'https://cdn.example/ch-hd/tracks-t1/mono.m3u8' }]);
  assert.equal(r.variant, 'https://cdn.example/ch-hd/tracks-v5a1/mono.m3u8');
  assert.deepEqual(subRenditions('#EXTM3U\n#EXTINF:6,\na.ts', 'http://h/x.m3u8').subs, []);
  assert.deepEqual(segments('#EXTM3U\n#EXTINF:6.000,\nhttps://h/a.webvtt\n#EXTINF:6.000,\nb.webvtt', 'https://h/p/m.m3u8'), ['https://h/a.webvtt', 'https://h/p/b.webvtt']);
});

test('HLS subtitles: WebVTT cues in stream time, plain text', () => {
  const c = parseVtt(VTT);
  assert.equal(c.length, 2);
  assert.equal(c[0].start.toFixed(3), '4014.037');
  assert.equal(c[0].text, 'MUSIK SPIELT:\nEin Lied erklingt leise,');
  assert.equal(c[1].text, 'Zum Schluss sage ich,');
  const shifted = parseVtt('WEBVTT\nX-TIMESTAMP-MAP=MPEGTS:900000,LOCAL:00:00:00.000\n\n00:00:01.000 --> 00:00:02.000\nhi\n');
  assert.equal(shifted[0].start, 11, 'MPEGTS 900000 = 10 s');
});

test('HLS subtitles: PTS from an MPEG-TS packet, and cue lookup across PTS rollover', () => {
  assert.equal(tsPts(tsPacket(4038.077))?.toFixed(3), '4038.077');
  assert.equal(tsPts(tsPacket(95000))?.toFixed(3), '95000.000', 'uses the 33rd bit');
  assert.equal(tsPts(new Uint8Array(188)), null);
  const cues = parseVtt(VTT);
  assert.deepEqual(activeAt(cues, 4014.5), { text: 'MUSIK SPIELT:\nEin Lied erklingt leise,', ms: 697 });
  assert.equal(activeAt(cues, 4020).text, '');
  const wrap = 2 ** 33 / 90000;
  assert.equal(activeAt([{ start: wrap - 0.5, end: 0.5, text: 'x' }], 0.1).text, 'x');
});

test('HLS subtitles: a cue shows at the matching picture time (seekable.start ↔ first segment PTS)', async () => {
  // Measured on the TV: first segment PTS 4038.077 at seekable.start 246 → offset 3792.077.
  const files: Record<string, string | Uint8Array> = {
    'https://h/v.m3u8': '#EXTM3U\n#EXTINF:6,\nhttps://h/v1.ts\n',
    'https://h/v1.ts': tsPacket(4038.077),
    'https://h/s.m3u8': '#EXTM3U\n#EXTINF:6,\nhttps://h/s1.webvtt\n',
    'https://h/s1.webvtt': VTT,
  };
  const get: Get = async (url) => { const f = files[url]; if (f === undefined) throw new Error('404'); return typeof f === 'string' ? { text: f } : { bytes: f }; };
  const video = { currentTime: 4014.5 - 3792.077, duration: Infinity, seekable: { length: 1, start: () => 246 } } as unknown as HTMLVideoElement;
  const shown: [number, string][] = [];
  const r = new HlsSubs(video, { lang: 'deu', name: 'deu t1', uri: 'https://h/s.m3u8' }, 'https://h/v.m3u8', (ms, t) => shown.push([ms, t]), get);
  r.start();
  await new Promise((ok) => setTimeout(ok, 450));
  r.stop();
  assert.equal(shown[0][1], 'MUSIK SPIELT:\nEin Lied erklingt leise,');
  assert.deepEqual(shown[shown.length - 1], [0, ''], 'stop clears the text');
});

test('audio languages from the stream table (PMT), in table order', async () => {
  const { tsAudioLangs } = await import('./ts.ts');
  // PAT → PMT pid 0x100; PMT: video (0x1b), AAC rus, AAC eng, AC-3 (private 0x06 + 0x6a) without language.
  const pkt = (pid: number, section: number[]) => { const b = new Uint8Array(188).fill(0xff); b.set([0x47, 0x40 | (pid >> 8), pid & 0xff, 0x10, 0, ...section]); return b; };
  const pat = [0x00, 0xb0, 13, 0, 1, 0xc1, 0, 0, 0, 1, 0xe1, 0x00, 0, 0, 0, 0];
  const lang = (l: string) => [0x0a, 4, ...[...l].map((c) => c.charCodeAt(0)), 0];
  const es = (type: number, pid: number, desc: number[]) => [type, 0xe0 | (pid >> 8), pid & 0xff, 0xf0, desc.length, ...desc];
  const body = [...es(0x1b, 0x101, []), ...es(0x0f, 0x102, lang('rus')), ...es(0x0f, 0x103, lang('eng')), ...es(0x06, 0x104, [0x6a, 1, 0])];
  const pmt = [0x02, 0xb0, 9 + body.length + 4, 0, 1, 0xc1, 0, 0, 0xe1, 0x01, 0xf0, 0, ...body, 0, 0, 0, 0];
  const b = new Uint8Array(376); b.set(pkt(0, pat), 0); b.set(pkt(0x100, pmt), 188);
  assert.deepEqual(tsAudioLangs(b), ['rus', 'eng', '']);
  assert.equal(tsAudioLangs(new Uint8Array(188)), null);
});
