// One moment of the film as a picture: node still.mjs out.jpg seconds [--no-type] [--crop]
// --crop keeps only the wide picture between the black bars, which is also the shape of a DEV cover.
import { execFileSync } from 'node:child_process';
import { renameSync, writeFileSync } from 'node:fs';
import { studio } from './shoot.mjs';

const [out, t, ...flags] = process.argv.slice(2);
const s = await studio({ scale: 2 });
await s.open('w=3840&h=2160');
await s.page.evaluate(([x, type]) => window.film.frame(x, { samples: 96, type }), [Number(t), !flags.includes('--no-type')]);
writeFileSync(out, await s.grab(97));
await s.browser.close();
if (flags.includes('--crop')) {
  const cut = out.replace(/\.jpg$/, '.cut.jpg');
  execFileSync('ffmpeg', ['-v', 'error', '-y', '-i', out, '-vf', 'crop=3830:1608:5:276,scale=2000:840:flags=lanczos', '-q:v', '2', cut]);
  renameSync(cut, out);
}
