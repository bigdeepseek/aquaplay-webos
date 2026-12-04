// AquaPlay's crash detector (js/crash.js) decides on pagehide/unload how the app
// ended. On Samsung, pressing Exit unloads the page while it is still visible, so
// the detector records a clean close. webOS hides the card first and only then
// unloads, so a user exit was recorded as a close by the TV and the next start
// warned about it. The bridge's listeners register first (the bridge loads before
// AquaPlay's scripts), so they run first: an unload right after the hide (webOS's
// close animation) is the user closing the app, and AquaPlay's own Crash.bye marks
// it clean before the detector looks. An app hidden for longer was backgrounded,
// and its end is left to the detector (killed in the background means no warning).

const GRACE_MS = 3000; // the detector's own "just hidden" window

/** Unloading now counts as the user closing the app (not the TV killing it). */
export function isUserClose(hidden: boolean, hiddenAt: number, now: number): boolean {
  return !hidden || (hiddenAt > 0 && now - hiddenAt < GRACE_MS);
}

interface Crash { bye?: (reason: string) => void }

export function installExitMark(win: Window & { Crash?: Crash }): void {
  let hiddenAt = 0;
  win.document.addEventListener('visibilitychange', () => {
    hiddenAt = win.document.hidden ? Date.now() : 0;
  }, false);
  const mark = (): void => {
    if (!isUserClose(win.document.hidden, hiddenAt, Date.now())) return;
    try { win.Crash?.bye?.('closed'); } catch { /* never break unload */ }
  };
  win.addEventListener('pagehide', mark, false);
  win.addEventListener('unload', mark, false);
}
