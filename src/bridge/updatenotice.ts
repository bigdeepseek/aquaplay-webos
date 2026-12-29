// AquaPlay's own updater is off here (it installs Samsung packages), so nothing would tell that this app
// has fallen behind. GitHub is asked once a day for AquaPlay's newest release; when that is higher than the
// one inside this app, every start names it for two seconds until the app is updated. Nothing waits for it
// or has to be pressed.
import { KEPT, safe, say, type AquaWindow } from '../aquaplay.ts';
import type { GetText } from '../net.ts';

const RELEASE = 'https://api.github.com/repos/AquaPlayIPTV/aquaplay-samsung/releases/latest';
const DAY = 24 * 60 * 60 * 1000;
const SETTLED = 3 * DAY;        // a release pulled back or replaced within days is never named
const ASK_AFTER = 20_000, SHOW_AFTER = 1500, SHOW_FOR = 2000;

interface State { asked?: number; version?: string }

/** Whether version `a` is higher than `b`. */
export function isNewer(a: string, b: string): boolean {
  const x = a.split('.').map(Number), y = b.split('.').map(Number);
  const i = x.findIndex((n, at) => n !== (y[at] || 0));
  return i >= 0 && x[i] > (y[i] || 0);
}

/** The version in GitHub's answer, once it is a few days old. */
export function settledVersion(answer: string, now: number): string | undefined {
  const release = JSON.parse(answer) as { tag_name?: string; published_at?: string };
  const version = /^v?(\d+(?:\.\d+)+)$/.exec(release.tag_name || '')?.[1];
  return version && now - Date.parse(release.published_at || '') >= SETTLED ? version : undefined;
}

export function installUpdateNotice(win: AquaWindow, ours: string, get: GetText): void {
  const doc = win.document;
  const state: State = safe(() => JSON.parse(win.localStorage.getItem(KEPT.update) || '{}') as State) || {};
  const keep = () => safe(() => win.localStorage.setItem(KEPT.update, JSON.stringify(state)));

  const show = () => {
    if (doc.hidden) return;     // loaded ahead by the TV: shown when it is opened
    doc.removeEventListener('visibilitychange', show);
    const box = doc.createElement('div');
    box.id = 'webos-update';
    box.textContent = say(win, 'AquaPlay {v} is available', { v: state.version || '' });
    box.style.cssText = 'position:fixed;left:50%;transform:translateX(-50%);bottom:7%;z-index:99999;padding:22px 44px;border-radius:22px;background:#111;white-space:nowrap;pointer-events:none;font-size:36px;font-weight:600;color:#fff';
    doc.body.appendChild(box);
    win.setTimeout(() => box.remove(), SHOW_FOR);
  };

  const ask = async () => {
    if (Date.now() - (state.asked || 0) < DAY) return;
    try {
      state.version = settledVersion((await get(RELEASE)).text, Date.now()) || state.version;
      state.asked = Date.now();
      keep();
    } catch { /* offline: asked again at the next start */ }
  };

  win.addEventListener('load', () => {
    if (state.version && isNewer(state.version, ours)) {
      doc.addEventListener('visibilitychange', show);
      win.setTimeout(show, SHOW_AFTER);   // AquaPlay has its language by then
    }
    win.setTimeout(ask, ASK_AFTER);
  });
}
