import { test, mock } from 'node:test';
import assert from 'node:assert/strict';
import { installSleepGuard, WARN_MIN } from './sleepguard.ts';

function setup(playing = true) {
  const handlers: Record<string, () => void> = {};
  let sleep = 0;
  const calls: number[] = [];
  const win = {
    document: { addEventListener: (ev: string, f: () => void) => { handlers[ev] = f; } },
    Idle: { setSleep: (m: number) => { sleep = m; calls.push(m); }, sleepMinutes: () => sleep },
    Player: { isPlaying: () => playing },
  };
  return { win, handlers, calls, fire: () => { sleep = 0; }, setUser: (m: number) => { sleep = m; } };
}

test('sleep guard: an hour without the remote while playing starts AquaPlay\'s sleep timer; any input cancels', () => {
  mock.timers.enable({ apis: ['setInterval', 'Date'] });
  try {
    const s = setup();
    installSleepGuard(s.win as never, 60000, 1000);
    mock.timers.tick(59000);
    assert.deepEqual(s.calls, []);
    mock.timers.tick(2000);
    assert.deepEqual(s.calls, [WARN_MIN], 'warning started');
    s.handlers.keydown();
    assert.deepEqual(s.calls, [WARN_MIN, 0], 'a key cancels it');
    mock.timers.tick(30000);
    assert.equal(s.calls.length, 2, 'and the hour starts again');
  } finally { mock.timers.reset(); }
});

test('sleep guard: leaves the viewer\'s own timer and idle menus alone', () => {
  mock.timers.enable({ apis: ['setInterval', 'Date'] });
  try {
    const s = setup();
    s.setUser(90);
    installSleepGuard(s.win as never, 60000, 1000);
    mock.timers.tick(200000);
    s.handlers.mousemove();
    assert.deepEqual(s.calls, [], 'own timer untouched, input does not cancel it');
    const idle = setup(false);
    installSleepGuard(idle.win as never, 60000, 1000);
    mock.timers.tick(200000);
    assert.deepEqual(idle.calls, [], 'nothing playing: nothing to stop');
  } finally { mock.timers.reset(); }
});
