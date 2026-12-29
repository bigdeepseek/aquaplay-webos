// The remote's keys: the one list of codes, and the one way to press a key from code.
// AquaPlay reads event.keyCode from a document 'keydown'/'keyup' listener and
// knows Tizen's codes. Every webOS remote code already matches Tizen's except
// Back, so only that one is re-dispatched (as Tizen's 10009).
export const KEY = {
  ok: 13, esc: 27, left: 37, up: 38, right: 39, down: 40, back: 461, tizenBack: 10009, info: 457,
  channelUp: 33, channelDown: 34, red: 403, green: 404, yellow: 405, blue: 406,
  play: 415, pause: 19, stop: 413, rewind: 412, forward: 417,
} as const;

export const isBack = (code: number): boolean => code === KEY.back || code === KEY.tizenBack || code === KEY.esc;

// Names AquaPlay matches in getSupportedKeys(); codes are the webOS ones.
export const SUPPORTED_KEYS: { name: string; code: number }[] = [
  { name: 'ChannelUp', code: KEY.channelUp }, { name: 'ChannelDown', code: KEY.channelDown },
  { name: 'ColorF0Red', code: KEY.red }, { name: 'ColorF1Green', code: KEY.green },
  { name: 'ColorF2Yellow', code: KEY.yellow }, { name: 'ColorF3Blue', code: KEY.blue },
  { name: 'MediaPlay', code: KEY.play }, { name: 'MediaPause', code: KEY.pause },
  { name: 'MediaStop', code: KEY.stop }, { name: 'MediaRewind', code: KEY.rewind },
  { name: 'MediaFastForward', code: KEY.forward }, { name: 'Info', code: KEY.info },
  ...'0123456789'.split('').map((d) => ({ name: d, code: 48 + Number(d) })),
];

/** The same key event with another code. */
function recoded(e: KeyboardEvent, code: number): KeyboardEvent {
  const ev = new KeyboardEvent(e.type, { bubbles: true, cancelable: true, key: e.key, code: e.code, repeat: e.repeat });
  for (const name of ['keyCode', 'which']) Object.defineProperty(ev, name, { get: () => code });
  return ev;
}

/** Nobody else sees this event. */
export function swallow(e: Event): void { e.preventDefault(); e.stopImmediatePropagation(); }

export function installKeyRemap(win: Window): void {
  const handler = (e: KeyboardEvent) => {
    if (e.keyCode !== KEY.back) return;
    swallow(e);
    (win.document.activeElement || win.document.body || win.document).dispatchEvent(recoded(e, KEY.tizenBack));
  };
  win.addEventListener('keydown', handler, true);
  win.addEventListener('keyup', handler, true);
}
