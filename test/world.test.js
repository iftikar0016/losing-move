import test from 'node:test';
import assert from 'node:assert/strict';
import { clock, legalMoves, newGame, outcomes, play, seeded, won, TIME } from '../src/world.js';
import { afterMove, best, worst } from '../src/solver.js';

// Walk every position that can be reached at all.
const seen = new Map();
const queue = [newGame()];
while (queue.length) {
  const s = queue.pop();
  const k = JSON.stringify(s);
  if (seen.has(k)) continue;
  seen.set(k, s);
  for (const m of legalMoves(s)) for (const o of outcomes(s, m.id)) queue.push(o.state);
}
const all = [...seen.values()];

test('every move everywhere: probabilities add up to 1, money never goes negative, time moves forward', () => {
  for (const s of all) for (const m of legalMoves(s)) {
    const list = outcomes(s, m.id);
    assert.ok(Math.abs(list.reduce((a, o) => a + o.p, 0) - 1) < 1e-9, m.id);
    for (const o of list) {
      assert.ok(o.p > 0, m.id);
      assert.ok(o.state.cash >= 0, `${m.id} leaves $${o.state.cash}`);
      assert.ok(o.state.t > s.t, `${m.id} takes no time`);
      assert.equal(o.state.moves, s.moves + 1);
    }
  }
});

test('a night that is not over always has a move, and one that is over has none', () => {
  for (const s of all) assert.equal(legalMoves(s).length === 0, s.over);
});

test('nobody travels without a ticket, and a refunded seat cannot be flown', () => {
  for (const s of all) for (const m of legalMoves(s)) {
    const trip = m.id.match(/^board_(.+)$/)?.[1];
    if (trip) assert.ok(s.tickets.includes(trip), `${m.id} with ${s.tickets}`);
  }
});

test('home by 08:00 wins, a minute later does not', () => {
  const s = newGame();
  assert.equal(won({ ...s, homeAt: TIME.deadline }), true);
  assert.equal(won({ ...s, homeAt: TIME.deadline + 1 }), false);
  assert.equal(won(s), false);
});

/** Play a list of moves, always taking the likeliest outcome. */
const likely = (s, moves) => moves.reduce((at, id) => outcomes(at, id).reduce((a, b) => (b.p > a.p ? b : a)).state, s);
const perfect = (s) => best(s).odds;

test('the hotel is a trap with a way out: hand back the old seat before boarding', () => {
  const s = likely(newGame(), ['search_flights', 'hold_seat', 'buy_flight', 'book_hotel']);
  assert.equal(s.cash, 25);
  assert.ok(perfect(s) > 0.9, 'a perfect player can still save it');
  assert.ok(Math.abs(afterMove(s, 'refund_ticket', perfect) - perfect(s)) < 1e-9, 'handing back the old seat saves it');
  assert.equal(afterMove(s, 'board_kestrel', perfect), 0, 'boarding right away loses it');
});

test('and the bill arrives hours later, as a declined card', () => {
  const s = likely(newGame(), ['search_flights', 'hold_seat', 'buy_flight', 'book_hotel', 'board_kestrel']);
  const [taxi] = outcomes(s, 'taxi_home');
  assert.match(taxi.text, /Card declined: the taxi is \$70 and the card has \$25\./);
  assert.equal(clock(outcomes(taxi.state, 'shuttle_home')[0].state.homeAt), '08:20');
});

test('the last stretch tries the fastest ride first, the cheaper one on a tie, and walking last', () => {
  const rides = (place, t, cash) => {
    let s = { ...newGame(), place, t, cash, tickets: [] };
    const tried = [];
    while (!s.over) { const [m] = legalMoves(s); assert.equal(legalMoves(s).length, 1); tried.push(m.id.replace('_home', '')); s = outcomes(s, m.id)[0].state; }
    return `${tried.join(' ')} ${clock(s.homeAt)}`;
  };
  assert.equal(rides('landed', 555, 70), 'taxi 06:45');
  assert.equal(rides('landed', 555, 69), 'taxi shuttle 08:20');
  assert.equal(rides('landed', 555, 9), 'taxi shuttle walk 09:19');
  assert.equal(rides('harbour', 590, 200), 'ferry 07:30');
  assert.equal(rides('harbour', 610, 200), 'taxi 07:50');
  assert.equal(rides('harbour', 610, 20), 'taxi ferry 08:30');
});

test('sampling a move follows its listed probabilities', () => {
  let s = newGame();
  s = outcomes(s, 'search_ground')[0].state;
  s = outcomes(s, 'buy_bus_ticket')[0].state;
  const random = seeded(42);
  const n = 20000;
  const count = {};
  for (let i = 0; i < n; i++) { const { t } = play(s, 'board_bus', random).state; count[t] = (count[t] ?? 0) + 1; }
  assert.ok(Math.abs(count[590] / n - 0.5) < 0.015);
  assert.ok(Math.abs(count[610] / n - 0.3) < 0.015);
  assert.ok(Math.abs(count[640] / n - 0.2) < 0.015);
});

test('best and worst play bracket every position', () => {
  for (const s of all.filter((_, i) => i % 50 === 0)) assert.ok(worst(s) <= best(s).odds + 1e-9);
});
