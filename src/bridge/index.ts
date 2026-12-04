// Loaded before AquaPlay's own scripts. Makes webOS look like a Samsung TV to
// AquaPlay's Tizen code path, which is tuned for TV remotes and native playback.
import { AVPlay } from './avplay.ts';
import { installKeyRemap } from './keys.ts';
import { createTizen } from './tizen.ts';
import { installInfoLookup } from '../extras/info/index.ts';
import { installHousekeeping } from './housekeeping.ts';
import { installPointer } from './pointer.ts';
import { installSleepGuard } from './sleepguard.ts';
import { installAdult } from './adult.ts';
import { installExitMark } from './exitmark.ts';

declare const __APP_ID__: string;
declare const __AQUAPLAY_VERSION__: string;

interface W extends Window {
  tizen?: unknown; webapis?: unknown; PalmSystem?: { platformBack?(): void };
  AQUAPLAY_UPDATE?: { url: string }; AquaPlayWebOS?: unknown;
}
const w = window as W;

function exitApp(): void {
  try { w.close(); } catch { /* fall through */ }
  try { w.PalmSystem?.platformBack?.(); } catch { /* not on webOS */ }
}

function videoHost(): HTMLElement {
  const layer = document.getElementById('video-layer');
  return layer || document.body;
}

// A refill must end before AquaPlay's freeze protection (Settings: reload after N s) would reload the channel.
const holdCap = () => {
  try {
    const st = (w as unknown as { Store?: { settings?: () => { freezeReload?: number } } }).Store?.settings?.();
    const n = Number(st && st.freezeReload);
    return n > 0 ? Math.max(1000, n * 1000 - 1500) : undefined;
  } catch { return undefined; }
};
const avplay = new AVPlay(videoHost, holdCap);
w.webapis = { avplay };
w.tizen = createTizen({ id: __APP_ID__, version: __AQUAPLAY_VERSION__ }, exitApp);
// AquaPlay's own switch: its updater fetches Samsung .wgt releases, which a
// webOS TV cannot install. Updates come as a new .ipk instead.
w.AQUAPLAY_UPDATE = { url: '' };
w.AquaPlayWebOS = { version: __AQUAPLAY_VERSION__, avplay };
// The info card listens first so, while it is open, it gets keys before the Back remap.
installInfoLookup(w);
installKeyRemap(w);
installHousekeeping(w);
// Magic Remote: clicks steer AquaPlay's own focus; not while the info card (its own surface) is open.
installPointer(w, () => !!document.getElementById('webos-info'));
// A forgotten TV: AquaPlay's own sleep flow after an hour without the remote.
installSleepGuard(w as never);
// Parental control: AquaPlay's adult check also knows group names beyond English.
installAdult(w);
// Exit on the remote: webOS hides the card before unloading, which AquaPlay's
// crash detector read as a close by the TV and warned about on the next start.
installExitMark(w as never);

// Tizen draws video through an <object type="application/avplayer"> hole; here
// the bridge's <video> is the picture, so the placeholder stays invisible.
const style = document.createElement('style');
// Tizen leaves html/body transparent over its video plane; webOS would show
// its default white there, so the canvas behind the page is painted black.
style.textContent = 'html{background:#000!important}#av-player{display:none!important}';
document.head.appendChild(style);
