// AquaPlay never lets the cursor into the guide of a channel that has none, yet leaves it there, with the last
// programme's description, when the channel changes meanwhile. Here the cursor goes back to the list, by AquaPlay's own key.
import { safe, whenReady, type AquaWindow } from '../aquaplay.ts';

export const EMPTY_GUIDE_IDS = ['epg-panel', 'epg-empty'];

export function installEmptyGuide(win: AquaWindow): void {
  whenReady(win, () => {
    const [panel, empty] = EMPTY_GUIDE_IDS.map((id) => win.document.getElementById(id));
    if (!panel || !empty) return;
    const leave = () => { if (panel.classList.contains('active') && !empty.classList.contains('hidden')) safe(() => win.Keys?.act?.('left')); };
    const seen = new MutationObserver(leave);
    for (const e of [panel, empty]) seen.observe(e, { attributes: true, attributeFilter: ['class'] });
  });
}
