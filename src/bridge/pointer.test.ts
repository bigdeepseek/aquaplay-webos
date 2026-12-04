import { test } from 'node:test';
import assert from 'node:assert/strict';
import { stepToward } from './pointer.ts';

const row = (y: number) => ({ x: 40, y, w: 820, h: 90 });
const tile = (x: number, y: number) => ({ x, y, w: 200, h: 300 });

test('pointer steering: the arrow that moves AquaPlay focus toward the clicked item', () => {
  assert.equal(stepToward(row(100), row(400)), 'down');
  assert.equal(stepToward(row(400), row(100)), 'up');
  assert.equal(stepToward(row(100), row(110)), null, 'already there');
  assert.equal(stepToward(tile(100, 300), tile(560, 300)), 'right');
  assert.equal(stepToward(tile(560, 700), tile(100, 700)), 'left');
});

test('pointer steering always reaches the clicked item in a grid', () => {
  const W = 236, H = 400;                    // a 6-column poster grid
  for (const [from, to] of [[[5, 0], [0, 3]], [[0, 3], [5, 0]], [[2, 2], [2, 2]], [[0, 0], [5, 6]]] as [number, number][][]) {
    let c = from[0], r = from[1], steps = 0;
    for (;;) {
      const d = stepToward(tile(c * W, r * H), tile(to[0] * W, to[1] * H));
      if (!d) break;
      if (d === 'left') c--; else if (d === 'right') c++; else if (d === 'up') r--; else r++;
      assert.ok(++steps < 30, 'converges');
    }
    assert.deepEqual([c, r], to);
  }
});
