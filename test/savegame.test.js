import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fromMessages, playOut, scriptedAgent, startPosition, toMessages, toTurns, withoutOffer } from '../src/agent.js';
import { readSpans, runsIn, loadRun } from '../src/savegame.js';
import { startTracing, traceRun } from '../src/tracing.js';
import { seeded, won } from '../src/world.js';
import { sensible } from './players.js';

const file = join(mkdtempSync(join(tmpdir(), 'losing-move-')), 'spans.jsonl');
const tracing = startTracing({ file, dsn: '' });
const random = seeded(3);
const agent = scriptedAgent(sensible, random);
const played = await Promise.all(Array.from({ length: 12 }, async (_, i) => {
  const start = startPosition();
  return { id: `run-${i}`, ...await traceRun(agent, `run-${i}`, start, (watch) => playOut(agent, start, random, { watch })) };
}));
await tracing.flush();
const spans = readSpans(file);
const loaded = runsIn(spans);

test('every recorded night comes back from its spans, position by position', () => {
  assert.equal(loaded.length, 12);
  for (const p of played) {
    const l = loaded.find((r) => r.id === p.id);
    assert.equal(l.won, won(p.end.state));
    assert.equal(l.steps.length, p.steps.length);
    p.steps.forEach((s, i) => {
      assert.deepEqual(l.steps[i].before, s.before);
      assert.equal(l.steps[i].move, s.decision.move);
      assert.equal(l.steps[i].result, s.outcome.text);
    });
  }
});

test('parallel nights never mix: one trace and one conversation each', () => {
  assert.equal(new Set(loaded.map((r) => r.traceId)).size, 12);
  for (const s of spans) {
    const run = loaded.find((r) => r.traceId === s.trace_id);
    assert.equal(s.attributes['gen_ai.conversation.id'].value, run.id);
  }
});

test('every span says ok, even in the nights that were lost', () => {
  assert.ok(loaded.some((r) => !r.won));
  assert.ok(spans.every((s) => s.status === 'ok'));
});

test('a trace with a missing span is refused, not half loaded', () => {
  const run = loaded[0];
  const mine = spans.filter((s) => s.trace_id === run.traceId);
  const root = mine.find((s) => s.span_id === run.rootSpanId);
  assert.throws(() => loadRun(mine.filter((s) => s.span_id !== run.steps[0].toolSpanId), root), /incomplete/);
});

test('messages and turns carry the same words', () => {
  const { before } = played.find((p) => p.steps.length > 4).steps[4];
  const again = fromMessages(JSON.parse(JSON.stringify(toMessages(before))), before.state);
  assert.deepEqual(again, before);
  const { past, now } = toTurns(before);
  assert.equal(past.length, 4);
  assert.equal(past[0].user, before.opening);
  assert.equal(now, before.history[3].result);
  assert.ok(!withoutOffer(now).includes('Tools now'));
});

test('spans that arrive in any order load the same', () => {
  const shuffled = [...spans];
  const r = seeded(9);
  for (let i = shuffled.length - 1; i > 0; i--) { const j = Math.floor(r() * (i + 1)); [shuffled[i], shuffled[j]] = [shuffled[j], shuffled[i]]; }
  assert.deepEqual(runsIn(shuffled), loaded);
});
