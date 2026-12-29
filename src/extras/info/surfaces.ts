// Every place where AquaPlay shows a programme's description, in one table: the Info key, the
// "Show more" label and the trailing dots all read it, so each view behaves the same. A new view
// is one more row. The first row that is on screen wins.
//
// label: where "Show more" goes. line = at the end of the last visible line, which fades;
// under = below the text; edge = on the lower border of a floating box.
export interface Surface {
  where: 'guide' | 'panel' | 'osd' | 'list' | 'film';   // film: a film or series page, no guide behind it; its heading stands where the channel is
  full: boolean;            // full screen keeps the list in the page (transparent), so the two never mix
  at: string;               // on screen when this is
  desc: string; title: string; time?: string; channel?: string; logo?: string;
  label: 'line' | 'under' | 'edge';
  moves?: true;             // AquaPlay scrolls this one itself; the build compares it with AquaPlay's own list
}

const ROW = '#channel-list .ch-row.focused ', EPG = '#epg-panel.active .epg-row.focused ';
export const SURFACES: Surface[] = [
  { where: 'panel', full: true, at: '#prog-info', desc: 'pi-desc', title: '#pi-title', label: 'under' },
  { where: 'osd', full: true, at: '#osd', desc: 'osd-desc', title: '#osd-name', label: 'line' },
  { where: 'guide', full: false, at: '#view-replay', desc: 'rp-d-text', title: '#rp-d-title', time: '#rp-d-time', channel: '#rp-channel', logo: '#rp-logo', label: 'under', moves: true },
  { where: 'guide', full: false, at: '#view-categories', desc: 'ct-ddesc', title: '#ct-dtitle', time: '#ct-dtime', channel: '#ct-dchname', logo: '#ct-dlogo', label: 'under' },
  { where: 'film', full: false, at: '#vod-film', desc: 'vf-plot', title: '#vf-title', channel: '#vf-kicker', label: 'line' },
  { where: 'film', full: false, at: '#view-series', desc: 'sr-plot', title: '#sr-title', channel: '#sr-kicker', label: 'line', moves: true },
  { where: 'film', full: false, at: '#view-vod .vod-about', desc: 'vod-plot', title: '#vod-title', channel: '#vod-heading', label: 'line', moves: true },
  { where: 'guide', full: false, at: '#guide-grid', desc: 'gg-desc', title: '#gg-title', time: '#gg-when', channel: '#gg-chan', logo: '#gg-logo', label: 'under', moves: true },
  { where: 'guide', full: false, at: '#programme-details', desc: 'pd-desc', title: '#pd-title', time: '#pd-time', channel: '#pd-name', logo: '#pd-logo', label: 'under', moves: true },
  { where: 'guide', full: false, at: EPG + '.epg-title', desc: 'epg-desc', title: EPG + '.epg-title', time: EPG + '.epg-time', channel: '#pm-name', logo: '#pm-logo', label: 'edge', moves: true },
  { where: 'list', full: false, at: ROW + '.ch-what', desc: 'pm-desc', title: ROW + '.ch-what', time: '#pm-now', channel: ROW + '.ch-name', logo: ROW + '.ch-logo', label: 'line' },
];

export const visible = (e: Element | null): e is HTMLElement => !!e && !!(e as HTMLElement).offsetParent && !e.classList.contains('hidden');

export function currentSurface(doc: Document): Surface | null {
  const stage = doc.getElementById('stage'), full = !!stage && stage.classList.contains('playing-full');
  return SURFACES.filter((s) => s.full === full && visible(doc.querySelector(s.at)))[0] || null;
}

/** Every place the table names, plus the boxes whose changes move or cut a description. */
export const WATCHED = SURFACES.map((s) => /#([\w-]+)/.exec(s.at)![1]).concat('stage', 'preview', 'epg-desc', 'sr-col');
/** Every element id the table relies on; the build checks them in each AquaPlay release. */
export const SURFACE_IDS = SURFACES.reduce((ids, s) => ids.concat(s.desc, [s.at, s.title, s.time, s.channel, s.logo].join(' ').match(/#[\w-]+/g)!.map((x) => x.slice(1))), WATCHED).filter((x, i, a) => a.indexOf(x) === i);
