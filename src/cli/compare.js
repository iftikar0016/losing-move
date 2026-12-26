// Did a change to the agent help? Compares recorded nights before a fix with nights after it.
// Every attempt is listed, so a fix that did not work stays visible.
//   node src/cli/compare.js runs/v1.jsonl runs/v2.jsonl runs/v3.jsonl
import { writeFileSync } from 'node:fs';
import { VERSIONS } from '../agent.js';
import { change } from '../stats.js';
import { readSpans, runsIn } from '../savegame.js';

const files = process.argv.slice(2);
if (files.length < 2) throw new Error('Name the nights before the fix, then the nights after each attempt');

const [before, ...tries] = files.map((file) => {
  const nights = runsIn(readSpans(file));
  const mean = (f) => nights.reduce((a, n) => a + n.steps.reduce((b, s) => b + f(s), 0), 0) / nights.length;
  return {
    version: nights[0].version, n: nights.length, wins: nights.filter((r) => r.won).length,
    steps: mean(() => 1), tokens: mean((s) => s.tokens.input + s.tokens.output), seconds: mean((s) => s.ms / 1000),
  };
});
const pct = (x) => `${Math.round(100 * x)}%`;
const line = (s) => `${s.version}: ${s.wins} of ${s.n} nights home in time (${pct(s.wins / s.n)}), ${s.steps.toFixed(1)} steps, ${Math.round(s.tokens)} tokens a night`;

console.log(line(before));
for (const t of tries) {
  const d = change(before, t);
  Object.assign(t, d, {
    verdict: d.low > 0 ? 'better' : d.high < 0 ? 'worse' : 'unclear',
    added: VERSIONS[t.version].replace(VERSIONS[before.version], '').trim(),
  });
  console.log(`${line(t)}. Change ${Math.round(100 * d.change)} points, 95% interval ${Math.round(100 * d.low)} to ${Math.round(100 * d.high)}: ${t.verdict}.`);
}
writeFileSync('runs/fix.json', `${JSON.stringify({ before, tries }, null, 1)}\n`);
