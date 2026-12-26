// A person takes over a recorded night, in the browser. The luck happens there too, so nothing the
// page sends is taken on trust: every result must be one the world could really have given.
import { MAX_MOVES, outcomes, won } from './world.js';

const TEN_MINUTES = 600_000;

/** Replays a finished game against the rules. Throws if any part of it is impossible. */
export function checkTakeover(run, game) {
  const start = run?.steps[game?.step - 1];
  if (!start) throw new Error('There is no such moment');
  if (!Array.isArray(game.moves) || game.moves.length === 0 || game.moves.length > MAX_MOVES) throw new Error('That is not a finished game');
  let { state } = start;
  const steps = game.moves.map(({ move, text, ms }) => {
    const outcome = outcomes(state, move).find((o) => o.text === text);
    if (!outcome) throw new Error(`"${move}" cannot end that way`);
    state = outcome.state;
    return { move, result: outcome.text, ms: Math.min(TEN_MINUTES, Math.max(0, Number(ms) || 0)) };
  });
  if (!state.over) throw new Error('That is not a finished game');
  return { step: game.step, steps, won: won(state) };
}
