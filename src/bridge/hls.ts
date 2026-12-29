// HLS playlists: the one reader of master and media playlists, for playback, quality, audio names and subtitles.

export interface SubRendition { lang: string; name: string; uri: string }
/** `bound`: it has its sound or subtitles in separate playlists, so it cannot be played alone. */
interface Variant { bandwidth: number; uri: string; bound: boolean }
export interface Master { variants: Variant[]; subs: SubRendition[] }

export const isHls = (url: string): boolean => /\.m3u8?(\?|$)/i.test(url);

const attr = (line: string, name: string) => (new RegExp(name + '="([^"]*)"').exec(line) || [])[1] || '';
const absolute = (uri: string, base: string) => { try { return new URL(uri, base).href; } catch { return uri; } };
const linesOf = (text: string) => text.split(/\r?\n/).map((l) => l.trim()).filter(Boolean);
const isUri = (line: string) => line.charAt(0) !== '#';

/** A master playlist's qualities and subtitle renditions; both empty for a media playlist. */
export function parseMaster(text: string, base: string): Master {
  const out: Master = { variants: [], subs: [] };
  let info = '';
  for (const l of linesOf(text)) {
    if (/^#EXT-X-MEDIA:.*TYPE=SUBTITLES/.test(l) && attr(l, 'URI')) out.subs.push({ lang: attr(l, 'LANGUAGE'), name: attr(l, 'NAME'), uri: absolute(attr(l, 'URI'), base) });
    else if (/^#EXT-X-STREAM-INF/.test(l)) info = l;
    else if (info && isUri(l)) {
      out.variants.push({ bandwidth: Number((/[:,]BANDWIDTH=(\d+)/.exec(info) || [])[1]) || 0, uri: absolute(l, base), bound: /(AUDIO|SUBTITLES)="/.test(info) });
      info = '';
    }
  }
  return out;
}

/** The best variant inside [min, max], or the lowest if none fits. Null when there is nothing to choose or it would lose sound or subtitles. */
export function pickVariant(master: Master, min: number, max: number): string | null {
  const all = master.variants.filter((v) => v.bandwidth).sort((a, b) => a.bandwidth - b.bandwidth);
  if (all.length < 2 || master.variants.some((v) => v.bound)) return null;
  const fit = all.filter((v) => v.bandwidth >= min && v.bandwidth <= max);
  return (fit.pop() || all[0]).uri;
}

/** Segment URLs of a media playlist, oldest first. */
export const segments = (playlist: string, base: string): string[] => linesOf(playlist).filter(isUri).map((l) => absolute(l, base));
