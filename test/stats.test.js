import test from 'node:test';
import assert from 'node:assert/strict';
import { change, wilson } from '../src/stats.js';

const close = (a, b, d = 5e-4) => assert.ok(Math.abs(a - b) < d, `${a} is not ${b}`);

test('Wilson interval matches Newcombe 1998, table I: 81/263 is 0.2553 to 0.3662', () => {
  const [low, high] = wilson(81, 263);
  close(low, 0.2553); close(high, 0.3662);
});
test('Wilson interval stays inside 0 to 1 at the edges', () => {
  assert.equal(wilson(0, 20)[0], 0);
  close(wilson(0, 20)[1], 0.1611);
  assert.equal(wilson(20, 20)[1], 1);
});
test('Newcombe interval for a difference: 56/70 minus 48/80 is 0.0524 to 0.3339', () => {
  const d = change({ wins: 48, n: 80 }, { wins: 56, n: 70 });
  close(d.change, 0.2); close(d.low, 0.0524); close(d.high, 0.3339);
});
