// What each key does in the info panel, as one function without side effects: small guide text, then
// big, then the film card, then its full text, and back. The controller (index.ts) carries it out.
import { isBack, KEY } from '../../bridge/keys.ts';

export type Step = 'small' | 'big' | 'card' | 'detail';
export type Button = 'more' | 'less' | '';
export interface View {
  step: Step;
  full: boolean;        // opened over AquaPlay's own full-screen panel, which is the small step there
  button: Button;       // the button on screen; OK presses it
  asks: boolean;        // that button looks the whole text up in the databases
  loaded: boolean;      // the card is there; false while anything is being looked up
  many: boolean;        // other matches to choose from
}
export type Action = Step | 'close' | 'pass' | 'search' | 'refresh' | 'previous' | 'next' | 'up' | 'down' | 'none';

/** 'pass': close, and let the key do its usual job. */
export function onKey(code: number, v: View): Action {
  const { step } = v;
  if (isBack(code)) return step === 'detail' ? 'card' : step === 'card' ? 'big' : step === 'big' && !v.full ? 'small' : 'close';
  if (code === KEY.ok) return onOk(v);
  if (step === 'card' && !v.loaded && (code === KEY.info || code === KEY.red)) return 'none';   // one search at a time
  if (code === KEY.info) return step === 'small' ? 'big' : step === 'big' ? 'search' : step === 'card' && v.button ? 'detail' : 'small';
  if (code === KEY.up) return 'up';
  if (code === KEY.down) return 'down';
  if (step === 'small') return 'pass';
  if (code === KEY.red) return 'refresh';
  if (step === 'card' && v.many && code === KEY.left) return 'previous';
  if (step === 'card' && v.many && code === KEY.right) return 'next';
  return 'none';
}

/** OK presses the button; without one it closes. */
export function onOk(v: View): Action {
  if (!v.button) return 'close';
  if (v.step === 'card' && !v.loaded) return 'none';
  if (v.asks) return 'search';
  if (v.step === 'small') return 'big';
  if (v.step === 'big') return v.full ? 'close' : 'small';
  return v.step === 'card' ? 'detail' : 'card';
}

/**
 * The big panel's button depends on the text alone, never on the key that opened it or on how a search
 * ended: if the small panel had a button, this one has too. `cut`: the small panel could not show it all.
 * `short`: the guide sent it shortened. `ended`: a search for this programme ended without a card; it stays
 * so until the panel closes, so the button changes once at most and never back.
 */
export const bigButton = (cut: boolean, short: boolean, ended: boolean): Button => (cut ? 'less' : short ? (ended ? 'less' : 'more') : '');
