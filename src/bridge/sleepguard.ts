// Forgotten-TV guard. AquaPlay's sleep timer is set by hand each time; a channel left running plays
// forever. After IDLE_MS without the remote while something plays, start AquaPlay's own sleep timer
// with a short warning (its toast, its "still watching?" prompt, then it closes). Any input cancels;
// a timer the viewer set themselves is never touched.
import { safe, type Aqua } from '../aquaplay.ts';

const IDLE_MS = 120 * 60000;   // a full film without touching the remote; LG's own auto-off is 4 h
export const WARN_MIN = 2;

export function installSleepGuard(win: Pick<Aqua, 'Idle' | 'Player'> & { document: Pick<Document, 'addEventListener'> }, idleMs = IDLE_MS, every = 30000): () => void {
  let last = Date.now(), ours = false;
  const poke = () => {
    last = Date.now();
    if (ours) { ours = false; if (win.Idle && win.Idle.sleepMinutes()) win.Idle.setSleep(0); }
  };
  for (const ev of ['keydown', 'mousemove', 'mousedown', 'wheel']) win.document.addEventListener(ev, poke, true);
  const check = () => {
    const idle = win.Idle;
    if (!idle) return;
    if (ours) { if (!idle.sleepMinutes()) ours = false; return; }   // fired: AquaPlay's prompt took over
    if (idle.sleepMinutes()) { last = Date.now(); return; }          // the viewer's own timer
    if (!safe(() => win.Player?.isPlaying())) { last = Date.now(); return; }                      // only playback runs forever
    if (Date.now() - last >= idleMs) { ours = true; idle.setSleep(WARN_MIN); }
  };
  setInterval(check, every);
  return check;
}
