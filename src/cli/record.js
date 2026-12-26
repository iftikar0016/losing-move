// Let the agent play many nights and record each one as a Sentry trace.
//   node src/cli/record.js --runs 60 --seconds 150 --version v1
import { parseArgs } from 'node:util';
import { randomBytes } from 'node:crypto';
import { appleModel } from '../models/apple.js';
import { modelAgent, playOut, startPosition } from '../agent.js';
import { seeded, won } from '../world.js';
import { startTracing, traceRun } from '../tracing.js';

const { values: o } = parseArgs({ options: {
  runs: { type: 'string', default: '30' },
  seconds: { type: 'string', default: '60' },
  version: { type: 'string', default: 'v1' },
  seed: { type: 'string', default: '1' },
  temperature: { type: 'string', default: '1' },
  out: { type: 'string', default: 'runs/v1.jsonl' },
} });

const tracing = startTracing({ file: o.out });
const model = await appleModel({ temperature: Number(o.temperature) });
const agent = modelAgent(model, { version: o.version });
const end = performance.now() + Number(o.seconds) * 1000;
const until = () => { if (performance.now() > end) throw new Error('out of time'); };
const done = [];
const dropped = {};
let next = 0;

await Promise.all(Array.from({ length: 4 }, async () => {
  while (next < Number(o.runs) && performance.now() < end) {
    const n = next++;
    const id = `maya-${randomBytes(4).toString('hex')}`;
    const start = startPosition();
    try {
      const r = await traceRun(agent, id, start, (watch) => playOut(agent, start, seeded(Number(o.seed) * 100_000 + n), { watch, until }));
      done.push(r);
    } catch (e) { dropped[e.message] = (dropped[e.message] ?? 0) + 1; }
  }
}));
await tracing.flush();
model.close();
const wins = done.filter((r) => won(r.end.state)).length;
console.log(`${done.length} nights recorded in ${o.out}, ${wins} got Maya home in time (${Math.round((100 * wins) / done.length)}%). ${model.stats.calls} model calls, ${model.stats.retries} retried.`, Object.keys(dropped).length ? dropped : '');
console.log(tracing.live ? 'Sent to Sentry too.' : 'No SENTRY_DSN set, so nothing left this Mac.');
