// The model that ships with macOS, through the small Swift bridge in tools/apple-model.
import { spawn } from 'node:child_process';
import { createInterface } from 'node:readline';
import { existsSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

const BINARY = fileURLToPath(new URL('../../tools/apple-model/apple-model', import.meta.url));
const TRIES = 4; // the system's safety filter sometimes rejects harmless replies

export async function appleModel({ temperature = 1 } = {}) {
  if (!existsSync(BINARY)) throw new Error('Build the model bridge first: npm run build:model');
  const child = spawn(BINARY, { stdio: ['pipe', 'pipe', 'inherit'] });
  const waiting = new Map();
  const stats = { calls: 0, retries: 0 };
  let nextId = 1;
  let dead = null;

  const stop = (err) => { dead ??= err; for (const w of waiting.values()) w.reject(dead); waiting.clear(); };
  await new Promise((resolve, reject) => {
    createInterface({ input: child.stdout }).on('line', (line) => {
      const msg = JSON.parse(line);
      if (msg.ready) { resolve(); return; }
      if (msg.fatal) { reject(new Error(msg.fatal)); return; }
      const w = waiting.get(msg.id);
      waiting.delete(msg.id);
      if (msg.error) w?.reject(new Error(msg.error)); else w?.resolve(msg);
    });
    child.on('error', (e) => { reject(e); stop(e); });
    child.on('exit', (code) => { const e = new Error(`The model bridge stopped (code ${code})`); reject(e); stop(e); });
  });

  const send = (o) => child.stdin.write(`${JSON.stringify(o)}\n`);
  const once = (o) => new Promise((resolve, reject) => {
    if (dead) { reject(dead); return; }
    const id = nextId++;
    waiting.set(id, { resolve, reject });
    send({ ...o, id });
  });
  const ask = async (o) => {
    for (let attempt = 1; ; attempt++) {
      stats.calls++;
      try { return await once(o); } catch (e) {
        if (dead || attempt >= TRIES) throw e;
        stats.retries++;
      }
    }
  };
  const usage = (a) => ({ input: a.input, cached: a.cached, output: a.output });

  return {
    name: 'apple-on-device', provider: 'apple', temperature, stats,
    /** Pick one of the tools, given the written conversation so far. Nothing is remembered in between. */
    async choose(system, { past, now }, tools) {
      const a = await ask({ op: 'choose', system, turns: past, text: now, tools, temperature });
      if (!tools.includes(a.tool)) throw new Error(`The model chose "${a.tool}", which was not on offer`);
      return { move: a.tool, ms: a.ms, usage: usage(a) };
    },
    async explain(system, text) {
      const a = await ask({ op: 'explain', system, text, temperature: 0.3 });
      return { text: a.text.trim().split('\n')[0], ms: a.ms, usage: usage(a) };
    },
    close() { child.stdin.end(); },
  };
}
