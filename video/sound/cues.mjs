// Asks the film when things happen, so the sound can be placed to match: node cues.mjs
import { writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { studio } from '../shoot.mjs';

const s = await studio();
await s.open('w=320&h=180');
writeFileSync(join(import.meta.dirname, 'cues.json'), JSON.stringify(await s.page.evaluate(() => window.film.cues())));
await s.browser.close();
