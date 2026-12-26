// A fingerprint of the world's rules. A run can only be replayed in the world it was played in.
import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';

export const RULES = createHash('sha256').update(readFileSync(new URL('./world.js', import.meta.url))).digest('hex');
