// Contact sheets of the film: node sheet.mjs outdir "t1,t2,…" [samples] [columns]
import { studio } from './shoot.mjs'; import { writeFileSync, mkdirSync } from 'node:fs'; import { execFileSync } from 'node:child_process'; import { join } from 'node:path';
const [dir, list, samples = '16', cols = '4', name = 'sheet'] = process.argv.slice(2); const times = list.split(',').map(Number); mkdirSync(dir, { recursive: true });
const s = await studio(); await s.open('w=1280&h=720'); const t0 = Date.now();
for (const [i, t] of times.entries()) { await s.page.evaluate(([x, n]) => window.film.frame(x, { samples: n }), [t, Number(samples)]); writeFileSync(join(dir, `${name}${String(i).padStart(2, '0')}.jpg`), await s.grab(88)); }
await s.browser.close(); const n = times.length; const c = Number(cols); const rows = Math.ceil(n / c);
execFileSync('ffmpeg', ['-v', 'error', '-y', '-start_number', '0', '-i', join(dir, `${name}%02d.jpg`), '-frames:v', '1', '-vf', `scale=${Math.round(1920 / c)}:-1,tile=${c}x${rows}`, '-q:v', '3', join(dir, `${name}.jpg`)]); console.log(n, 'frames in', ((Date.now() - t0) / 1000).toFixed(1) + 's');
