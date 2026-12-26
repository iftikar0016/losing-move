// The world is small enough to solve exactly, like a chess endgame tablebase.
// That gives true odds to check the replay engine against.
import { legalMoves, outcomes, won } from './world.js';

const key = (s) => [s.t, s.cash, s.place, s.tickets.slice().sort().join('+'), s.hold, s.kestrelSeat, s.train, s.hotel, s.knowsAir, s.knowsGround, s.declined.join('+'), s.moves, s.over, s.homeAt].join('|');

const bestMemo = new Map();

/** Odds of getting Maya home if every move from here on is perfect. */
export function best(state) {
  if (state.over) return { odds: won(state) ? 1 : 0, move: null };
  const k = key(state);
  const known = bestMemo.get(k);
  if (known) return known;
  let top = { odds: -1, move: null };
  for (const m of legalMoves(state)) {
    const odds = afterMove(state, m.id, (s) => best(s).odds);
    if (odds > top.odds + 1e-12) top = { odds, move: m.id };
  }
  bestMemo.set(k, top);
  return top;
}

const worstMemo = new Map();

/** Odds of getting Maya home if every move from here on is the worst one available. */
export function worst(state) {
  if (state.over) return won(state) ? 1 : 0;
  const k = key(state);
  if (!worstMemo.has(k)) worstMemo.set(k, Math.min(...legalMoves(state).map((m) => afterMove(state, m.id, worst))));
  return worstMemo.get(k);
}

/** 1 or 0 when no choice and no luck can change the result any more, otherwise null. */
export function sealed(state) {
  if (best(state).odds === 0) return 0;
  return worst(state) >= 1 - 1e-12 ? 1 : null;
}

/** Odds after a chosen move, averaged over everything the weather and other travellers might do. */
export const afterMove = (state, moveId, oddsOf) => outcomes(state, moveId).reduce((sum, o) => sum + o.p * oddsOf(o.state), 0);

/** Exact odds for a player whose choices are known probabilities: weights(state) -> { moveId: p }. */
export function exactOdds(weights) {
  const memo = new Map();
  const odds = (s) => {
    if (s.over) return won(s) ? 1 : 0;
    const k = key(s);
    if (memo.has(k)) return memo.get(k);
    let v = 0;
    for (const [id, p] of Object.entries(weights(s))) if (p > 0) v += p * afterMove(s, id, odds);
    memo.set(k, v);
    return v;
  };
  return odds;
}

export const solvedPositions = () => bestMemo.size;
