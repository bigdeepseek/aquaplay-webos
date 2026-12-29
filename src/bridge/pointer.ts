// Magic Remote: AquaPlay has a complete pointer mode (clicks, wheel, seek bar, pause button) that it
// switches off on TVs, as a Samsung remote has no pointer. LG's has one, so it is switched on again.
import { whenReady, type AquaWindow } from '../aquaplay.ts';

export function installPointer(win: AquaWindow, owned: () => boolean): void {
  whenReady(win, () => { if (win.U) win.U.noPointer = false; });
  // While the info card is open the pointer is the card's: AquaPlay sees neither clicks nor the wheel.
  for (const type of ['click', 'mousedown', 'wheel', 'contextmenu']) {
    win.document.addEventListener(type, (e) => {
      if (owned() && !(e.target instanceof Element && e.target.closest('#webos-info'))) e.stopImmediatePropagation();
    }, true);
  }
}
