// The replay engine: how good were the odds before and after every step of a finished run?
//
// 1. Load the run and stand at each step. Let the same agent play on from there, many times, with
//    fresh luck. The share of replays that still get Maya home is the win chance at that step.
// 2. A step has two halves. The agent chooses; then the world answers. Replaying from the chosen
//    move, before the world has answered, separates a bad decision from bad luck.
// 3. The decision with the biggest drop is only a suspect: with several steps, one will look bad by
//    chance. So the suspect is measured again with new replays, and only those count.
import { playOut } from './agent.js';
import { legalMoves, outcomes, won } from './world.js';
import { Z999, change, wilson } from './stats.js';

const keyOf = (position) => JSON.stringify([position.state, position.history.map((h) => [h.move, h.result])]);

export class Replays {
  /**
   * @param agent   the agent under study; it must be the same one that played the recorded run
   * @param sealed  state -> 1, 0 or null when the result can no longer change (optional)
   * @param trace   wraps each replay for Sentry (optional)
   * @param known   results of earlier replays by this same agent, from `save()` (optional)
   */
  constructor(agent, { random = Math.random, sealed = null, parallel = 4, trace = null, until = null, known = {} } = {}) {
    Object.assign(this, { agent, random, sealed, parallel, trace, until });
    // position -> results of replays that stood there
    this.library = new Map(Object.entries(known).map(([key, list]) => [key, [...list].map((c) => c === '1')]));
    this.played = 0;
    this.shared = 0;
    this.failed = 0;
  }

  /** Everything learned so far, compact enough to keep on disk: one 1 or 0 per replay. */
  save() {
    return Object.fromEntries([...this.library].filter(([, list]) => list.length).map(([key, list]) => [key, list.map(Number).join('')]));
  }

  results(position, force = null) {
    const key = keyOf(position) + (force ?? '');
    if (!this.library.has(key)) this.library.set(key, []);
    return this.library.get(key);
  }

  async one(position, { force = null, share = true, from = null } = {}) {
    const run = async (watch) => {
      const r = await playOut(this.agent, position, this.random, { force, sealed: this.sealed, watch, until: this.until });
      return { ...r, won: r.settled === null ? won(r.end.state) : r.settled === 1 };
    };
    const r = this.trace && from ? await this.trace(this.agent, { ...from, force }, run) : await run(null);
    this.played += 1;
    if (share) {
      // A replay that passes through another step of the run, in exactly the same situation,
      // is a fair replay of that step too.
      r.steps.forEach((s, i) => {
        if (i > 0) { this.results(s.before).push(r.won); this.shared += 1; }
        if (i > 0 || !force) this.results(s.before, s.decision.move).push(r.won);
      });
    }
    return r.won;
  }

  /** The tally of exactly `n` replays from a position, playing only the ones that are missing. */
  async odds(position, n, { force = null, fresh = false, from = null } = {}) {
    const { state } = position;
    const sure = force ? null : state.over ? Number(won(state)) : (this.sealed?.(state) ?? null);
    if (sure !== null) return tally(Array(n).fill(sure === 1), true);
    const list = fresh ? [] : this.results(position, force);
    let missing = Math.max(0, n - list.length);
    const worker = async () => {
      while (missing > 0) {
        missing -= 1;
        try { list.push(await this.one(position, { force, share: !fresh, from })); } catch (e) {
          if (e.message === 'out of time') throw e;
          this.failed += 1;
          missing += this.failed > 50 ? 0 : 1;
        }
      }
    };
    await Promise.all(Array.from({ length: this.parallel }, worker));
    return tally(list.slice(0, n)); // the first n, so every step is judged on the same number
  }

  /** How replays from a position ended, by the move they started with. Best first. */
  byMove(position) {
    return legalMoves(position.state)
      .map((m) => ({ move: m.id, ...tally(this.results(position, m.id)) }))
      .filter((m) => m.n > 0)
      .sort((a, b) => b.odds - a.odds || b.n - a.n)
      .map(({ move, wins, n }) => ({ move, wins, n }));
  }
}

/**
 * Do the replays behave like the recordings? Compares both at every moment that many recorded
 * nights went through. If they disagree, the replayed agent is not the recorded one, and nothing
 * it says about the recording can be trusted.
 */
export function selfCheck(runs, replays, { least = 10 } = {}) {
  const recorded = new Map();
  for (const run of runs) for (const s of run.steps) {
    const key = keyOf(s.before);
    if (!recorded.has(key)) recorded.set(key, { position: s.before, list: [] });
    recorded.get(key).list.push(run.won);
  }
  const compared = [];
  for (const [key, r] of recorded) {
    const replayed = replays.library.get(key) ?? [];
    if (r.list.length < least || replayed.length < least) continue;
    const a = tally(r.list);
    const b = tally(replayed);
    const d = change(a, b, Z999); // strict, because many moments are compared
    compared.push({
      after: r.position.history.map((h) => h.move),
      recorded: { wins: a.wins, n: a.n }, replayed: { wins: b.wins, n: b.n },
      agree: d.low <= 0 && d.high >= 0,
    });
  }
  return compared.sort((a, b) => a.after.length - b.after.length);
}

function tally(list, certain = false) {
  const wins = list.filter(Boolean).length;
  const n = list.length;
  const [low, high] = certain ? [wins / n, wins / n] : wilson(wins, n);
  return { wins, n, odds: wins / n, low, high, certain };
}

const isLucky = (position, move) => outcomes(position.state, move).length > 1;

/** The whole post-game analysis of one recorded run. */
export async function analyse(run, replays, { pilot = 40, confirm = 80 } = {}) {
  const at = (i) => run.steps[i];
  const source = (i) => ({ from: { traceId: run.traceId, spanId: at(i).spanId }, step: i + 1 });
  const last = run.steps.length - 1;
  const ending = { wins: run.won ? 1 : 0, n: 1, odds: run.won ? 1 : 0, low: run.won ? 1 : 0, high: run.won ? 1 : 0, certain: true };

  const before = [];
  const chosen = [];
  for (let i = 0; i <= last; i++) {
    before[i] = await replays.odds(at(i).before, pilot, { from: source(i) });
  }
  for (let i = 0; i <= last; i++) {
    // Choice and luck are told apart only where it matters: the odds moved, and luck had a say.
    const after = i === last ? ending : before[i + 1];
    const moved = Math.abs(after.odds - before[i].odds) >= 0.1;
    chosen[i] = moved && isLucky(at(i).before, at(i).move)
      ? await replays.odds(at(i).before, pilot, { force: at(i).move, from: source(i) })
      : after;
  }

  const steps = run.steps.map((s, i) => {
    const after = i === last ? ending : before[i + 1];
    return {
      step: s.step, move: s.move, result: s.result, before: before[i], chosen: chosen[i], after,
      decision: chosen[i].odds - before[i].odds,
      luck: after.odds - chosen[i].odds,
      byMove: replays.byMove(s.before),
    };
  });

  let losingMove = null;
  if (!run.won) {
    const suspect = steps.reduce((a, b) => (b.decision < a.decision ? b : a));
    if (suspect.decision < 0) {
      const i = suspect.step - 1;
      const b = await replays.odds(at(i).before, confirm, { fresh: true, from: source(i) });
      const c = await replays.odds(at(i).before, confirm, { force: suspect.move, fresh: true, from: source(i) });
      const drop = change(b, c);
      losingMove = { step: suspect.step, move: suspect.move, before: b, after: c, ...drop, confirmed: drop.high < 0 };
    }
  }

  // A mistake is not always what lost the night. If luck took more than the worst decision did,
  // the decision was a mistake and the luck was the end of it.
  const worstLuck = Math.min(...steps.map((s) => s.luck));
  const decisive = Boolean(losingMove?.confirmed && losingMove.change <= worstLuck);
  if (losingMove) losingMove.decisive = decisive;
  for (const s of steps) {
    s.verdict = 'fine';
    if (losingMove?.confirmed && s.step === losingMove.step) s.verdict = decisive ? 'losing_move' : 'mistake';
    if (s.luck === worstLuck && s.luck <= -0.25 && !decisive && !run.won) s.verdict = s.verdict === 'mistake' ? 'gamble' : 'bad_luck';
    else if (s.verdict === 'fine' && s.before.odds <= 0.1 && !run.won) s.verdict = 'already_lost';
  }
  return { id: run.id, traceId: run.traceId, version: run.version, won: run.won, steps, losingMove, played: replays.played, shared: replays.shared, failed: replays.failed };
}
