// AquaPlay reads event.keyCode from a document 'keydown'/'keyup' listener and
// knows Tizen's codes. Every webOS remote code already matches Tizen's except
// Back, so only that one is re-dispatched (as Tizen's 10009).
export const WEBOS_BACK = 461;
export const TIZEN_BACK = 10009;
export const REMAP: Record<number, number> = { [WEBOS_BACK]: TIZEN_BACK };

// Names AquaPlay matches in getSupportedKeys(); codes are the webOS ones.
export const SUPPORTED_KEYS: { name: string; code: number }[] = [
  { name: 'ChannelUp', code: 33 }, { name: 'ChannelDown', code: 34 },
  { name: 'ColorF0Red', code: 403 }, { name: 'ColorF1Green', code: 404 },
  { name: 'ColorF2Yellow', code: 405 }, { name: 'ColorF3Blue', code: 406 },
  { name: 'MediaPlay', code: 415 }, { name: 'MediaPause', code: 19 },
  { name: 'MediaStop', code: 413 }, { name: 'MediaRewind', code: 412 },
  { name: 'MediaFastForward', code: 417 }, { name: 'Info', code: 457 },
  ...'0123456789'.split('').map((d) => ({ name: d, code: 48 + Number(d) })),
];

export function remapEvent(e: KeyboardEvent): KeyboardEvent | null {
  const to = REMAP[e.keyCode];
  if (!to) return null;
  const ev = new KeyboardEvent(e.type, { bubbles: true, cancelable: true, key: e.key, code: e.code, repeat: e.repeat });
  Object.defineProperty(ev, 'keyCode', { get: () => to });
  Object.defineProperty(ev, 'which', { get: () => to });
  return ev;
}

export function installKeyRemap(win: Window): void {
  const handler = (e: KeyboardEvent) => {
    const ev = remapEvent(e);
    if (!ev) return;
    e.preventDefault();
    e.stopImmediatePropagation();
    (win.document.activeElement || win.document.body || win.document).dispatchEvent(ev);
  };
  win.addEventListener('keydown', handler, true);
  win.addEventListener('keyup', handler, true);
}
