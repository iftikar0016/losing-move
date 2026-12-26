import test from 'node:test';
import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { gunzipSync } from 'node:zlib';
import { playOut, scriptedAgent, startPosition } from '../src/agent.js';
import { readSpans } from '../src/savegame.js';
import { startTracing, traceReplay } from '../src/tracing.js';
import { seeded, won } from '../src/world.js';
import { sensible } from './players.js';

test('a burst of replays reaches Sentry whole, even when Sentry answers slowly', async () => {
  let received = 0;
  const server = createServer(async (req, res) => {
    const chunks = [];
    for await (const c of req) chunks.push(c);
    const raw = Buffer.concat(chunks);
    const body = (req.headers['content-encoding'] === 'gzip' ? gunzipSync(raw) : raw).toString();
    received += body.split('\n').filter((l) => l.startsWith('{"items"') || l.includes('"items":['))
      .reduce((n, l) => n + JSON.parse(l).items.length, 0);
    setTimeout(() => res.end('{}'), 50);
  }).listen(0, '127.0.0.1');
  await new Promise((r) => server.once('listening', r));

  const file = join(mkdtempSync(join(tmpdir(), 'losing-move-')), 'spans.jsonl');
  const tracing = startTracing({ file, dsn: `http://key@127.0.0.1:${server.address().port}/1` });
  const random = seeded(1);
  const agent = scriptedAgent(sensible, random);
  const from = { traceId: 'a'.repeat(32), spanId: 'b'.repeat(16) };
  await Promise.all(Array.from({ length: 400 }, () => traceReplay(agent, { from, step: 1 }, async (watch) => {
    const r = await playOut(agent, startPosition(), random, { watch });
    return { ...r, won: won(r.end.state) };
  })));
  await tracing.flush();
  server.closeAllConnections();
  server.close();
  const sent = readSpans(file).length;
  assert.ok(sent > 2000, `only ${sent} spans made`);
  assert.equal(received, sent);
});
