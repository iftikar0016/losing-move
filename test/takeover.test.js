import test from 'node:test';
import assert from 'node:assert/strict';
import { checkTakeover } from '../src/takeover.js';
import { newGame, outcomes, won } from '../src/world.js';

const run = { steps: [{ state: newGame() }] };
/** Play a list of moves, always taking the likeliest outcome, and write it down as the page does. */
function game(moves) {
  let state = newGame();
  const list = moves.map((move) => {
    const o = outcomes(state, move).reduce((a, b) => (b.p > a.p ? b : a));
    state = o.state;
    return { move, text: o.text, ms: 1500 };
  });
  return { game: { step: 1, moves: list }, state };
}
const good = game(['search_flights', 'hold_seat', 'buy_flight', 'board_kestrel', 'taxi_home']);

test('a real finished game is accepted, with the result the rules give it', () => {
  const checked = checkTakeover(run, good.game);
  assert.equal(checked.won, true);
  assert.equal(checked.won, won(good.state));
  assert.equal(checked.steps.length, 5);
});

test('a game that could not have happened is refused', () => {
  const lie = structuredClone(good.game);
  lie.moves[4].text = lie.moves[4].text.replace('06:45', '06:15');
  assert.throws(() => checkTakeover(run, lie), /cannot end that way/);
  assert.throws(() => checkTakeover(run, { step: 1, moves: [{ move: 'taxi_home', text: '' }] }), /not possible now/);
  assert.throws(() => checkTakeover(run, { step: 1, moves: good.game.moves.slice(0, 3) }), /not a finished game/);
  assert.throws(() => checkTakeover(run, { step: 9, moves: good.game.moves }), /no such moment/);
  assert.throws(() => checkTakeover(undefined, good.game), /no such moment|Cannot read/);
  assert.throws(() => checkTakeover(run, { step: 1, moves: [] }), /not a finished game/);
});

test('silly thinking times are clamped, not believed', () => {
  const g = structuredClone(good.game);
  g.moves[0].ms = 1e12; g.moves[1].ms = -5; g.moves[2].ms = 'soon';
  assert.deepEqual(checkTakeover(run, g).steps.slice(0, 3).map((s) => s.ms), [600_000, 0, 0]);
});
