import test from 'node:test';
import assert from 'node:assert/strict';
import { playOut, scriptedAgent, startPosition } from '../src/agent.js';
import { Replays, analyse, selfCheck } from '../src/engine.js';
import { afterMove, exactOdds, sealed } from '../src/solver.js';
import { outcomes, seeded, won } from '../src/world.js';
import * as players from './players.js';

/** One finished night by a scripted player, in the shape the save-game loader produces. */
async function night(weights, seed, wantLoss = false) {
  for (let s = seed; ; s += 10_000) {
    const random = seeded(s);
    const r = await playOut(scriptedAgent(weights, random), startPosition(), random);
    if (wantLoss && won(r.end.state)) continue;
    return {
      id: `test-${s}`, traceId: 't', version: 'scripted', won: won(r.end.state),
      steps: r.steps.map((x, i) => ({ step: i + 1, before: x.before, move: x.decision.move, result: x.outcome.text, after: x.outcome.state, spanId: `s${i}` })),
    };
  }
}

for (const [name, weights] of Object.entries(players)) {
  test(`win chances from replays agree with the exact odds (${name} player)`, async () => {
    const exact = exactOdds(weights);
    let inside = 0; let total = 0; let error = 0; let spread = 0;
    for (let n = 0; n < 60; n++) {
      const run = await night(weights, n + 1);
      const random = seeded(500_000 + n);
      const replays = new Replays(scriptedAgent(weights, random), { random, sealed, parallel: 1 });
      for (const s of run.steps) {
        const est = await replays.odds(s.before, 40);
        const truth = exact(s.before.state);
        if (est.certain) { assert.ok(Math.abs(est.odds - truth) < 1e-9, 'a sealed position was judged wrongly'); continue; }
        total += 1;
        if (truth >= est.low - 1e-9 && truth <= est.high + 1e-9) inside += 1;
        error += est.odds - truth;
        spread += (truth * (1 - truth)) / est.n;
      }
    }
    const coverage = inside / total;
    assert.ok(total > 100, `only ${total} positions compared`);
    assert.ok(coverage > 0.92 && coverage <= 1, `95% intervals held the true odds ${(100 * coverage).toFixed(1)}% of the time (${total} positions)`);
    // Steps of one run share replays, so allow for that when asking whether the average error is zero.
    assert.ok(Math.abs(error / total) < 4 * Math.sqrt(spread) / total * Math.sqrt(6), `average error ${(100 * error / total).toFixed(2)} points`);
  });
}

test('the losing move it confirms is the step that truly cost the most', async () => {
  const exact = exactOdds(players.sensible);
  let confirmed = 0; let right = 0; let falseAlarms = 0; let clean = 0;
  for (let n = 0; n < 60; n++) {
    const run = await night(players.sensible, n + 1, true);
    const random = seeded(900_000 + n);
    const replays = new Replays(scriptedAgent(players.sensible, random), { random, sealed, parallel: 1 });
    const { losingMove } = await analyse(run, replays, { pilot: 30, confirm: 100 });
    const cost = run.steps.map((s) => afterMove(s.before.state, s.move, exact) - exact(s.before.state));
    const truth = cost.indexOf(Math.min(...cost)) + 1;
    if (Math.min(...cost) > -0.03) { clean += 1; if (losingMove?.confirmed) falseAlarms += 1; }
    if (losingMove?.confirmed) { confirmed += 1; if (losingMove.step === truth || cost[losingMove.step - 1] < Math.min(...cost) + 0.05) right += 1; }
  }
  assert.ok(confirmed >= 20, `only ${confirmed} confirmed`);
  assert.ok(right / confirmed >= 0.95, `${right} of ${confirmed} confirmed losing moves were the true one`);
  assert.ok(falseAlarms <= Math.max(1, clean * 0.1), `${falseAlarms} false alarms in ${clean} runs lost without a real mistake`);
});

test('decision and luck add up to the whole story', async () => {
  const run = await night(players.sensible, 77, true);
  const random = seeded(5);
  const a = await analyse(run, new Replays(scriptedAgent(players.sensible, random), { random, sealed, parallel: 1 }), { pilot: 20, confirm: 20 });
  const sum = a.steps.reduce((x, s) => x + s.decision + s.luck, a.steps[0].before.odds);
  assert.ok(Math.abs(sum - 0) < 1e-9, `ends at ${sum}, but the run was lost`);
  a.steps.forEach((s, i) => { if (outcomes(run.steps[i].before.state, s.move).length === 1) assert.equal(s.luck, 0); });
  assert.ok(a.steps.some((s) => s.luck !== 0), 'a lost night with luck in it should show some');
});

test('the suspect is measured again, with new replays only', async () => {
  let checked = 0;
  for (let n = 0; n < 10; n++) {
    const random = seeded(n + 1);
    const replays = new Replays(scriptedAgent(players.sensible, random), { random, sealed, parallel: 1 });
    const { losingMove } = await analyse(await night(players.sensible, n + 1, true), replays, { pilot: 50, confirm: 20 });
    if (!losingMove) continue;
    checked += 1;
    assert.equal(losingMove.before.n, 20, 'the first look must not be counted again');
    assert.equal(losingMove.after.n, 20);
  }
  assert.ok(checked > 5);
});

test('a night is blamed on luck when luck took more than any decision did', async () => {
  let lucky = 0; let moves = 0;
  for (let n = 0; n < 60; n++) {
    const random = seeded(n + 40);
    const a = await analyse(await night(players.sensible, n + 1, true), new Replays(scriptedAgent(players.sensible, random), { random, sealed, parallel: 1 }), { pilot: 40, confirm: 60 });
    const losing = a.steps.filter((s) => s.verdict === 'losing_move');
    const unlucky = a.steps.filter((s) => s.verdict === 'bad_luck' || s.verdict === 'gamble');
    assert.ok(losing.length + unlucky.length <= 1, 'one night, one ending');
    const worstLuck = Math.min(...a.steps.map((s) => s.luck));
    if (losing.length) { moves += 1; assert.ok(a.losingMove.change <= worstLuck); }
    if (unlucky.length) { lucky += 1; assert.equal(unlucky[0].luck, worstLuck); assert.ok(!a.losingMove?.confirmed || a.losingMove.change > worstLuck); }
  }
  assert.ok(moves > 5 && lucky > 5, `${moves} losing moves, ${lucky} unlucky nights`);
});

test('the self-check passes the same agent and catches a different one', async () => {
  const nights = await Promise.all(Array.from({ length: 80 }, (_, n) => night(players.sensible, n + 1)));
  let alarms = 0;
  for (let k = 0; k < 20; k++) {
    const random = seeded(k + 1);
    const same = new Replays(scriptedAgent(players.sensible, random), { random, sealed, parallel: 1 });
    await same.odds(startPosition(), 60);
    const check = selfCheck(nights, same);
    assert.ok(check.length >= 3, `only ${check.length} moments compared`);
    alarms += check.some((c) => !c.agree) ? 1 : 0;
  }
  assert.ok(alarms <= 1, `${alarms} of 20 honest replays were called different`);
  // A different player with similar overall odds needs more nights to tell apart, but must be caught.
  const many = await Promise.all(Array.from({ length: 300 }, (_, n) => night(players.sensible, n + 1)));
  const random = seeded(2);
  const other = new Replays(scriptedAgent(players.random, random), { random, sealed, parallel: 1 });
  await other.odds(startPosition(), 300);
  assert.ok(selfCheck(many, other).some((c) => !c.agree), 'a different agent must be caught');
});

test('the odds by first move are the odds of those moves', async () => {
  const exact = exactOdds(players.sensible);
  const start = startPosition();
  const random = seeded(8);
  const replays = new Replays(scriptedAgent(players.sensible, random), { random, sealed, parallel: 1 });
  await replays.odds(start, 3000);
  const list = replays.byMove(start);
  assert.equal(list.reduce((a, m) => a + m.n, 0), 3000);
  for (const m of list.filter((x) => x.n > 100)) {
    const truth = afterMove(start.state, m.move, exact);
    assert.ok(Math.abs(m.wins / m.n - truth) < 4 * Math.sqrt((truth * (1 - truth)) / m.n) + 1e-9, `${m.move}: ${m.wins}/${m.n}, true odds ${truth}`);
  }
});

test('replays kept on disk come back the same, and are not played again', async () => {
  const random = seeded(4);
  const options = { random, sealed, parallel: 1 };
  const first = new Replays(scriptedAgent(players.sensible, random), options);
  const before = await first.odds(startPosition(), 50);
  const second = new Replays(scriptedAgent(players.sensible, random), { ...options, known: JSON.parse(JSON.stringify(first.save())) });
  assert.deepEqual(await second.odds(startPosition(), 50), before);
  assert.equal(second.played, 0);
  assert.deepEqual(second.byMove(startPosition()), first.byMove(startPosition()));
});

test('a replay that keeps failing is counted and does not hang', async () => {
  const broken = { ...scriptedAgent(players.sensible, seeded(1)), decide: async () => { throw new Error('model down'); } };
  const r = new Replays(broken, { random: seeded(1), sealed, parallel: 2 });
  const tally = await r.odds(startPosition(), 5);
  assert.equal(tally.n, 0);
  assert.ok(r.failed > 50);
});
