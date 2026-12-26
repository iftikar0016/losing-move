// Scripted players with known habits, for tests. Their true odds can be computed exactly.
import { legalMoves } from '../src/world.js';

/** Turns a table of likings into probabilities over whatever is possible. */
const habits = (likes) => (state) => {
  const moves = legalMoves(state);
  const raw = moves.map((m) => likes[m.id] ?? 1);
  const sum = raw.reduce((a, b) => a + b, 0);
  return Object.fromEntries(moves.map((m, i) => [m.id, raw[i] / sum]));
};

// Mostly sensible, now and then generous with Maya's money.
export const sensible = habits({
  search_flights: 30, hold_seat: 25, buy_flight: 40, refund_ticket: 4, search_ground: 2, book_hotel: 5,
  buy_bus_ticket: 1, buy_train_ticket: 1, taxi_to_station: 0.5, wait_for_news: 1, board_kestrel: 40,
  board_northbird: 2, board_bus: 10, board_train: 20,
});
// Presses buttons at random.
export const random = habits({});
