// Renders the whole film in short pieces, a few at a time: node master.mjs outdir [scale] [samples] [workers]
// Pieces that already exist are kept, so an interrupted render carries on where it stopped.
import { spawn } from 'node:child_process';
import { existsSync, mkdirSync, renameSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

const [out, scale = '2', samples = '64', workers = '2'] = process.argv.slice(2);
const FRAMES = 2429; // 101.2 seconds at 24 a second
const PIECE = 81;
mkdirSync(out, { recursive: true });
const pieces = [];
for (let a = 0; a < FRAMES; a += PIECE) pieces.push([a, Math.min(FRAMES, a + PIECE)]);
const name = (i) => join(out, `piece${String(i).padStart(2, '0')}.mp4`);
let next = 0;
let done = 0;
const t0 = Date.now();
async function worker() {
  while (next < pieces.length) {
    const i = next++;
    if (!existsSync(name(i))) {
      const part = name(i).replace('.mp4', '.part.mp4');
      const code = await new Promise((ok) => spawn('node', [join(import.meta.dirname, 'render.mjs'), part, ...pieces[i].map(String), scale, samples], { stdio: ['ignore', 'ignore', 'inherit'] }).on('close', ok));
      if (code !== 0) throw new Error(`piece ${i} failed`);
      renameSync(part, name(i));
    }
    done++;
    console.log(`${done}/${pieces.length} pieces, ${Math.round((Date.now() - t0) / 1000)}s`);
  }
}
await Promise.all(Array.from({ length: Number(workers) }, worker));
writeFileSync(join(out, 'list.txt'), pieces.map((_, i) => `file '${name(i)}'`).join('\n'));
console.log('all pieces rendered');
