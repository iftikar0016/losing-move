import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { playOut, scriptedAgent, startPosition } from '../src/agent.js';
import { readSpans, runsIn } from '../src/savegame.js';
import { sentryRuns } from '../src/sentry.js';
import { startTracing, traceRun } from '../src/tracing.js';
import { seeded } from '../src/world.js';
import { sensible } from './players.js';

const file = join(mkdtempSync(join(tmpdir(), 'losing-move-')), 'spans.jsonl');
const tracing = startTracing({ file, dsn: '' });
const random = seeded(3);
const agent = { ...scriptedAgent(sensible, random), temperature: 1, system: 'Be sensible.' };
for (let i = 0; i < 130; i++) await traceRun(agent, `run-${i}`, startPosition(), (watch) => playOut(agent, startPosition(), random, { watch }));
await tracing.flush();
const spans = readSpans(file);
const local = runsIn(spans);

/** Answers like Sentry's API: the fields asked for, a page at a time. */
function pretend(list) {
  const base = { id: 'span_id', trace: 'trace_id', parent_span: 'parent_span_id', 'span.name': 'name', 'span.status': 'status', 'precise.start_ts': 'start_timestamp', 'precise.finish_ts': 'end_timestamp' };
  return async (path) => {
    const q = new URL(path, 'http://x/').searchParams;
    const want = Object.fromEntries(q.get('query').split(' ').map((t) => t.split(/:(.*)/s).slice(0, 2)));
    assert.equal(want.project, 'p');
    delete want.project;
    const value = (s, f) => (f in base ? s[base[f]] : s.attributes[f.replace(/^tags\[(.*),.*\]$/, '$1')]?.value) ?? null;
    const offset = Number(q.get('cursor').split(':')[1]);
    const rows = list.filter((s) => Object.entries(want).every(([k, v]) => String(value(s, k)) === v));
    return { data: rows.slice(offset, offset + Number(q.get('per_page'))).map((s) => Object.fromEntries(q.getAll('field').map((f) => [f, value(s, f)]))) };
  };
}
const sentry = (list) => sentryRuns({ org: 'o', project: 'p', get: pretend(list) });

test('a run loaded from Sentry is the run that was recorded', async () => {
  assert.deepEqual(await sentry(spans).run(local[5].traceId), local[5]);
});

test('all its siblings are found, past the first page, and other agents are not', async () => {
  const stranger = structuredClone(spans.filter((s) => s.trace_id === local[0].traceId));
  stranger.forEach((s) => { s.trace_id = 'f'.repeat(32); if (s.attributes['losing_move.kind']) s.attributes['losing_move.version'].value = 'other'; });
  const { nights, incomplete } = await sentry([...spans, ...stranger]).siblings(local[5]);
  assert.equal(incomplete.length, 0);
  assert.deepEqual(nights, local.filter((r) => r !== local[5]));
});

test('a trace that is still arriving is refused, even if a whole step is missing', async () => {
  const run = local.find((r) => r.steps.length > 3);
  const gone = [run.steps[1].spanId, run.steps[1].toolSpanId];
  const partial = spans.filter((s) => !gone.includes(s.span_id));
  await assert.rejects(sentry(partial).run(run.traceId), /incomplete/);
  assert.deepEqual((await sentry(partial).siblings(local.find((r) => r !== run))).incomplete, [run.traceId]);
});

test('bad and unknown trace IDs get a clear answer', async () => {
  await assert.rejects(sentry(spans).run('abc OR 1'), /not a trace ID/);
  await assert.rejects(sentry(spans).run('0'.repeat(32)), /has no trace/);
  assert.throws(() => sentryRuns({}), /SENTRY_ORG/);
});
