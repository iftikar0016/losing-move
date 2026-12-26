// Find the losing move in recorded nights by replaying them from every step.
//
//   node src/cli/analyse.js                     one night for each different way of losing
//   node src/cli/analyse.js --id maya-805000bc  just this one
//   node src/cli/analyse.js --trace <trace ID>  load it, and the nights like it, from Sentry
import { parseArgs } from 'node:util';
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { appleModel } from '../models/apple.js';
import { modelAgent, withoutOffer } from '../agent.js';
import { Replays, analyse, selfCheck } from '../engine.js';
import { RULES } from '../rules.js';
import { readSpans, runsIn } from '../savegame.js';
import { sentryRuns, traceUrl } from '../sentry.js';
import { best, sealed } from '../solver.js';
import { seeded } from '../world.js';
import { startTracing, traceReplay, traceVerdicts } from '../tracing.js';

const { values: o } = parseArgs({ options: {
  from: { type: 'string', default: 'runs/v1.jsonl' },
  id: { type: 'string' },
  trace: { type: 'string' },
  ways: { type: 'string', default: '6' },
  pilot: { type: 'string', default: '40' },
  confirm: { type: 'string', default: '80' },
  seconds: { type: 'string', default: '600' },
  seed: { type: 'string', default: '7' },
  out: { type: 'string', default: 'runs/v1.analysis.json' },
} });

const { SENTRY_ORG: org, SENTRY_PROJECT: project } = process.env;
let nights;
let asked = o.id?.split(',');
if (o.trace) {
  const sentry = sentryRuns({ org, project });
  const runs = await Promise.all(o.trace.split(',').map((id) => sentry.run(id)));
  if (new Set(runs.map((r) => r.version + r.rules)).size > 1) throw new Error('Analyse one version of the agent at a time');
  const others = await sentry.siblings(runs[0]);
  nights = [...runs, ...others.nights.filter((n) => !runs.some((r) => r.id === n.id))];
  asked = runs.map((r) => r.id);
  console.log(`Loaded from Sentry: ${asked.join(', ')}, and ${nights.length - runs.length} more nights by the same agent${others.incomplete.length ? ` (${others.incomplete.length} not complete yet)` : ''}.`);
} else nights = runsIn(readSpans(o.from));
const lost = nights.filter((r) => !r.won);
const ways = [...Map.groupBy(lost, (r) => r.steps.map((s) => s.move).join(' > ')).values()].sort((a, b) => b.length - a.length);
const wanted = asked ? nights.filter((r) => asked.includes(r.id)) : ways.slice(0, Number(o.ways)).map((w) => w[0]);
if (wanted.length === 0) throw new Error(`Nothing to analyse in ${o.from}`);

const tracing = startTracing({ file: o.from.replace(/\.jsonl$/, '.replays.jsonl') });
const model = await appleModel({ temperature: wanted[0].temperature });
const agent = modelAgent(model, { version: wanted[0].version });
for (const r of wanted) {
  if (o.trace && !r.rules) throw new Error(`${r.id} cannot be replayed: its trace does not say which world it was played in`);
  // A replay by another agent, or in another world, would say nothing about this run.
  const changed = [[r.model, model.name, 'the model'], [r.temperature, model.temperature, 'the temperature'], [r.system, agent.system, 'the instructions'], [r.rules, RULES, 'the rules of the world']].filter(([then, now]) => then !== now);
  if (changed.length) throw new Error(`${r.id} cannot be replayed: ${changed.map(([, , what]) => what).join(' and ')} changed since it was recorded`);
}
const end = performance.now() + Number(o.seconds) * 1000;
const until = () => { if (performance.now() > end) throw new Error('out of time'); };

// Replays by exactly this agent in exactly this world are kept, so no moment is ever replayed twice.
const shelf = o.from.replace(/\.jsonl$/, '.library.json');
const who = JSON.stringify([model.name, model.temperature, agent.system, RULES]);
const kept = existsSync(shelf) ? JSON.parse(readFileSync(shelf, 'utf8')) : {};
const replays = new Replays(agent, { random: seeded(Number(o.seed) + (kept.sessions ?? 0)), sealed, trace: traceReplay, until, known: kept.who === who ? kept.results : {} });
const keep = () => writeFileSync(shelf, JSON.stringify({ who, sessions: (kept.sessions ?? 0) + 1, results: replays.save() }));
const pct = (x) => `${Math.round(100 * x)}%`.padStart(4);

const file = {
  model: model.name, version: agent.version, temperature: model.temperature, instructions: agent.system,
  nights: nights.length, won: nights.length - lost.length, ways: ways.length, runs: [], check: [],
};

for (const run of wanted) {
  const t = performance.now();
  const calls = model.stats.calls;
  let result;
  try { result = await analyse(run, replays, { pilot: Number(o.pilot), confirm: Number(o.confirm) }); } catch (e) {
    if (e.message !== 'out of time') throw e;
    keep();
    console.log(`\nRan out of time during ${run.id}; it is not saved.`);
    break;
  }
  const steps = [];
  for (const [i, s] of result.steps.entries()) {
    const { before, status, ms, tokens, spanId } = run.steps[i];
    const why = await agent.explain(before, s.move).catch(() => null);
    steps.push({ ...s, result: withoutOffer(s.result), status, ms, tokens, spanId, state: before.state, best: best(before.state).odds, why: why?.text ?? null });
  }
  traceVerdicts(run, steps.map((s) => ({ step: s.step, move: s.move, result: s.result, before: s.before.odds, after: s.after.odds, verdict: s.verdict })));

  const alike = ways.find((w) => w.includes(run))?.length ?? 1;
  file.runs.push({ ...result, steps, alike, url: org ? traceUrl(org, run.traceId) : null, homeAt: run.homeAt, seconds: run.seconds, calls: model.stats.calls - calls, tookSeconds: Math.round((performance.now() - t) / 1000) });
  file.check = selfCheck(nights, replays);
  writeFileSync(o.out, `${JSON.stringify(file, null, 1)}\n`);
  keep();

  console.log(`\n${run.id}  ${run.won ? 'home in time' : `lost, home ${run.homeAt ?? 'never'}`}, ${alike} night(s) went this way. ${file.runs.at(-1).calls} model calls, ${file.runs.at(-1).tookSeconds}s`);
  for (const s of steps) console.log(`  ${s.step}. ${s.move.padEnd(16)} ${pct(s.before.odds)} -> ${pct(s.chosen.odds)} -> ${pct(s.after.odds)}   best possible ${pct(s.best)}   ${s.verdict === 'fine' ? '' : s.verdict}`);
  const l = result.losingMove;
  if (l) {
    console.log(`  ${l.confirmed ? (l.decisive ? 'LOSING MOVE' : 'a mistake, but luck took more') : 'suspect, not confirmed'}: step ${l.step} ${l.move}. New replays: ${l.before.wins}/${l.before.n} before, ${l.after.wins}/${l.after.n} after. Change ${Math.round(100 * l.change)} points, 95% interval ${Math.round(100 * l.low)} to ${Math.round(100 * l.high)}.`);
    console.log(`  From that moment, by first move: ${steps[l.step - 1].byMove.map((m) => `${m.move} ${m.wins}/${m.n}`).join(', ')}`);
  }
}
await tracing.flush();
model.close();

const off = file.check.filter((c) => !c.agree);
console.log(`\nSelf-check: replays agree with the recorded nights at ${file.check.length - off.length} of ${file.check.length} shared moments.`);
for (const c of off) console.log(`  DO NOT TRUST: after [${c.after.join(', ')}] the recordings won ${c.recorded.wins}/${c.recorded.n}, replays ${c.replayed.wins}/${c.replayed.n}.`);
console.log(`${model.stats.calls} model calls, ${model.stats.retries} retried, ${replays.played} replays, ${replays.shared} results shared between steps.`);
