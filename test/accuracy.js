// How often is the engine right? Plays 400 lost nights with a scripted player whose true odds can be
// computed exactly, analyses each one, and compares. Takes a few seconds: npm run accuracy
import { playOut, scriptedAgent, startPosition } from '../src/agent.js';
import { Replays, analyse } from '../src/engine.js';
import { afterMove, exactOdds, sealed } from '../src/solver.js';
import { seeded, won } from '../src/world.js';
import { sensible } from './players.js';

const NIGHTS = 400;
const exact = exactOdds(sensible);
const n = { moments: 0, held: 0, off: 0, confirmed: 0, right: 0, big: 0, missed: 0, none: 0, alarms: 0 };

for (let i = 0; i < NIGHTS; i++) {
  let seed = i + 1;
  let played;
  do {
    const random = seeded(seed);
    played = await playOut(scriptedAgent(sensible, random), startPosition(), random);
    seed += 100_000;
  } while (won(played.end.state));
  const run = {
    id: `night-${i}`, traceId: 'none', won: false,
    steps: played.steps.map((s, k) => ({ step: k + 1, before: s.before, move: s.decision.move, result: s.outcome.text, spanId: 'none' })),
  };
  const random = seeded(7_000_000 + i);
  const { steps, losingMove } = await analyse(run, new Replays(scriptedAgent(sensible, random), { random, sealed, parallel: 1 }), { pilot: 40, confirm: 80 });

  steps.forEach((s, k) => {
    if (s.before.certain) return;
    const truth = exact(run.steps[k].before.state);
    n.moments += 1;
    n.off += Math.abs(truth - s.before.odds);
    if (truth >= s.before.low && truth <= s.before.high) n.held += 1;
  });
  const cost = run.steps.map((s) => afterMove(s.before.state, s.move, exact) - exact(s.before.state));
  const worst = Math.min(...cost);
  const found = Boolean(losingMove?.confirmed);
  if (found) { n.confirmed += 1; if (losingMove.step === cost.indexOf(worst) + 1) n.right += 1; }
  if (worst <= -0.2) { n.big += 1; if (!found) n.missed += 1; }
  if (worst > -0.05) { n.none += 1; if (found) n.alarms += 1; }
}

const pct = (a, b) => `${((100 * a) / b).toFixed(1)}%`;
console.log(`${NIGHTS} lost nights, true odds known exactly`);
console.log(`Win chances: off by ${((100 * n.off) / n.moments).toFixed(1)} points on average; the 95% interval held the truth ${pct(n.held, n.moments)} of the time (${n.moments} moments).`);
console.log(`Confirmed mistakes: ${n.right} of ${n.confirmed} were exactly the worst step (${pct(n.right, n.confirmed)}).`);
console.log(`Missed: ${n.missed} of ${n.big} mistakes that truly cost 20 points or more.`);
console.log(`False alarms: ${n.alarms} in ${n.none} nights lost without a real mistake.`);
