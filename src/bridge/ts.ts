// Minimal MPEG-TS readers for what webOS's player does not report: stream time (PTS) and audio languages.

/** Packets that start a payload: their stream id, and where the payload begins and ends. */
function* starts(b: Uint8Array): Generator<{ pid: number; at: number; end: number }> {
  for (let i = 0; i + 188 <= b.length; i += 188) {
    if (b[i] !== 0x47 || !(b[i + 1] & 0x40)) continue;                     // sync byte, payload start
    const skip = b[i + 3] & 0x20 ? 1 + b[i + 4] : 0;                       // adaptation field
    yield { pid: (b[i + 1] & 0x1f) << 8 | b[i + 2], at: i + 4 + skip, end: i + 188 };
  }
}

/** PTS (seconds) of the first PES packet in an MPEG-TS chunk, or null. */
export function tsPts(b: Uint8Array): number | null {
  for (const { at: p, end } of starts(b)) {
    if (p + 14 > end || b[p] || b[p + 1] || b[p + 2] !== 1 || !(b[p + 7] & 0x80)) continue;
    const q = p + 9;
    return ((b[q] & 0x0e) * 2 ** 29 + b[q + 1] * 2 ** 22 + (b[q + 2] & 0xfe) * 2 ** 14 + b[q + 3] * 2 ** 7 + (b[q + 4] >> 1)) / 90000;
  }
  return null;
}

const AUDIO_TYPES: Record<number, true> = { 0x03: true, 0x04: true, 0x0f: true, 0x11: true, 0x81: true, 0x87: true };

/** Audio streams of the first PMT, in table order (webOS lists audio tracks in this order): ISO 639 language or ''. */
export function tsAudioLangs(b: Uint8Array): string[] | null {
  let pmt = -1;
  for (const { pid, at, end: packetEnd } of starts(b)) {
    const p = at + 1 + b[at];                                               // pointer field
    if (pid === 0 && pmt < 0) { pmt = (b[p + 10] & 0x1f) << 8 | b[p + 11]; continue; }
    if (pid !== pmt || b[p] !== 0x02) continue;
    const end = Math.min(packetEnd, p + 3 + ((b[p + 1] & 0x0f) << 8 | b[p + 2]) - 4);
    const out: string[] = [];
    for (let q = p + 12 + ((b[p + 10] & 0x0f) << 8 | b[p + 11]); q + 5 <= end;) {
      const type = b[q], len = (b[q + 3] & 0x0f) << 8 | b[q + 4];
      let lang = '', audio = !!AUDIO_TYPES[type];
      for (let j = q + 5; j + 2 <= q + 5 + len;) {
        const tag = b[j], l = b[j + 1];
        if (tag === 0x0a && l >= 3) lang = String.fromCharCode(b[j + 2], b[j + 3], b[j + 4]).replace(/[^a-z]/gi, '');
        if (type === 0x06 && (tag === 0x6a || tag === 0x7a)) audio = true;   // AC-3 / E-AC-3 in private data
        j += 2 + l;
      }
      if (audio) out.push(lang);
      q += 5 + len;
    }
    return out;
  }
  return null;
}
