// Serves the page on this Mac only. The browser runs the same world.js and solver.js as the agent.
// Finished games come back to POST /takeover, are checked against the rules, and traced like a run.
import { createServer } from 'node:http';
import { existsSync, readFileSync } from 'node:fs';
import { readFile } from 'node:fs/promises';
import { extname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { readSpans } from '../savegame.js';
import { checkTakeover } from '../takeover.js';
import { startTracing, traceTakeover } from '../tracing.js';

const path = (file) => fileURLToPath(new URL(`../../${file}`, import.meta.url));
const FILES = {
  '/': 'web/index.html', '/style.css': 'web/style.css', '/app.js': 'web/app.js',
  '/world.js': 'src/world.js', '/solver.js': 'src/solver.js', '/data.json': 'runs/v1.analysis.json', '/fix.json': 'runs/fix.json',
};
const TYPES = { '.html': 'text/html', '.css': 'text/css', '.js': 'text/javascript', '.json': 'application/json' };
const GAMES = path('runs/takeovers.jsonl');
const LIMIT = 20_000; // bytes; a finished game is far smaller
const port = Number(process.env.PORT ?? 4173);

startTracing({ file: GAMES });

// How many people took over at each moment, and how many saved the night.
const tallies = new Map();
const count = (trace, step, won) => {
  const key = `${trace}:${step}`;
  const t = tallies.get(key) ?? { played: 0, saved: 0 };
  tallies.set(key, { played: t.played + 1, saved: t.saved + (won ? 1 : 0) });
  return tallies.get(key);
};
for (const s of existsSync(GAMES) ? readSpans(GAMES) : []) {
  const a = (name) => s.attributes[`losing_move.${name}`]?.value;
  if (a('kind') === 'takeover') count(a('from_trace'), a('from_step'), a('won'));
}

async function body(req) {
  let text = '';
  for await (const chunk of req) {
    text += chunk;
    if (text.length > LIMIT) throw new Error('Too much data');
  }
  return JSON.parse(text);
}

const send = (res, code, type, content) => res.writeHead(code, { 'content-type': `${type}; charset=utf-8`, 'cache-control': 'no-store' }).end(content);

createServer(async (req, res) => {
  const { pathname } = new URL(req.url, 'http://localhost');
  if (req.method === 'POST' && pathname === '/takeover') {
    try {
      const game = await body(req);
      const run = JSON.parse(readFileSync(path(FILES['/data.json']), 'utf8')).runs.find((r) => r.id === game.id);
      const checked = checkTakeover(run, game);
      traceTakeover(run, checked);
      send(res, 200, 'application/json', JSON.stringify(count(run.traceId, checked.step, checked.won)));
    } catch (e) { send(res, 400, 'application/json', JSON.stringify({ error: e.message })); }
    return;
  }
  const file = FILES[pathname];
  if (!file) { send(res, 404, 'text/plain', 'Not found'); return; }
  try { send(res, 200, TYPES[extname(file)], await readFile(path(file))); } catch { send(res, 404, 'text/plain', `${file} is missing. Run the analysis first.`); }
}).listen(port, '127.0.0.1', () => console.log(`Losing Move is at http://localhost:${port}`));
