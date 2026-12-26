// Load recorded runs from Sentry itself. All that is needed is a trace ID.
//
// Requests go through the `sentry` command, which holds the sign-in, so no token is kept here.
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import { loadRun } from './savegame.js';

const PAGE = 100;
const FIELDS = {
  'gen_ai.operation.name': 'gen_ai.operation.name',
  'gen_ai.conversation.id': 'gen_ai.conversation.id',
  'gen_ai.request.model': 'gen_ai.request.model',
  'gen_ai.request.temperature': 'gen_ai.request.temperature',
  'gen_ai.system_instructions': 'gen_ai.system_instructions',
  'gen_ai.input.messages': 'gen_ai.input.messages',
  'gen_ai.tool.name': 'gen_ai.tool.name',
  'gen_ai.tool.call.result': 'gen_ai.tool.call.result',
  'gen_ai.usage.input_tokens': 'gen_ai.usage.input_tokens',
  'gen_ai.usage.output_tokens': 'gen_ai.usage.output_tokens',
  'losing_move.kind': 'losing_move.kind',
  'losing_move.version': 'losing_move.version',
  'losing_move.rules': 'losing_move.rules',
  'losing_move.state': 'losing_move.state',
  'losing_move.home_at': 'losing_move.home_at',
  // Sentry wants the type spelled out for attributes of our own that are not text
  'tags[losing_move.step,number]': 'losing_move.step',
  'tags[losing_move.steps,number]': 'losing_move.steps',
  'tags[losing_move.won,boolean]': 'losing_move.won',
};
const ALWAYS = ['id', 'trace', 'timestamp', 'parent_span', 'span.name', 'span.status', 'precise.start_ts', 'precise.finish_ts'];

/** One row of a Sentry answer, in the shape the SDK sent it. */
function toSpan(row) {
  const attributes = {};
  for (const [field, name] of Object.entries(FIELDS)) {
    if (row[field] !== null && row[field] !== undefined && row[field] !== '') attributes[name] = { value: row[field] };
  }
  return {
    trace_id: row.trace, span_id: row.id, parent_span_id: row.parent_span, name: row['span.name'], status: row['span.status'],
    start_timestamp: row['precise.start_ts'], end_timestamp: row['precise.finish_ts'], attributes,
  };
}

async function viaCli(path) {
  try {
    const { stdout } = await promisify(execFile)('sentry', ['api', path], { maxBuffer: 2 ** 28 });
    return JSON.parse(stdout);
  } catch (e) {
    if (e.code === 'ENOENT') throw new Error('Loading from Sentry needs the sentry command: https://cli.sentry.dev');
    throw new Error(`Sentry did not answer: ${(e.stderr || e.message).trim().split('\n')[0]}`);
  }
}

/** @param get  asks Sentry's API for a path and returns the parsed answer; replaced in tests */
export function sentryRuns({ org, project, get = viaCli }) {
  if (!org || !project) throw new Error('Set SENTRY_ORG and SENTRY_PROJECT in .env to load runs from Sentry');

  /** Every span that matches, page after page. */
  async function search(query, fields = [...ALWAYS, ...Object.keys(FIELDS)]) {
    const rows = [];
    for (let offset = 0; ; offset += PAGE) {
      const params = new URLSearchParams([
        ['dataset', 'spans'], ['query', `project:${project} ${query}`], ['statsPeriod', '30d'], ['sort', '-timestamp'],
        ['per_page', String(PAGE)], ['cursor', `0:${offset}:0`], ...fields.map((f) => ['field', f]),
      ]);
      const { data } = await get(`organizations/${org}/events/?${params}`);
      rows.push(...data);
      if (data.length < PAGE) return rows;
    }
  }

  async function run(traceId) {
    if (!/^[0-9a-f]{32}$/.test(traceId)) throw new Error(`"${traceId}" is not a trace ID`);
    const spans = (await search(`trace:${traceId}`)).map(toSpan);
    if (spans.length === 0) throw new Error(`Sentry has no trace ${traceId} in ${org}/${project}. New traces take a minute or two to appear.`);
    const root = spans.find((s) => s.attributes['losing_move.kind']?.value === 'run');
    if (!root) throw new Error(`Trace ${traceId} is not a complete recorded night`);
    return loadRun(spans, root);
  }

  /** Every other night the same agent played in the same world. Nights still arriving are left out and counted. */
  async function siblings(of) {
    const roots = await search(`losing_move.kind:run losing_move.version:${of.version} losing_move.rules:${of.rules}`, ['id', 'trace', 'timestamp']);
    const ids = [...new Set(roots.map((r) => r.trace))].filter((id) => id !== of.traceId);
    const nights = [];
    const incomplete = [];
    await Promise.all(Array.from({ length: 6 }, async () => {
      while (ids.length) {
        const id = ids.pop();
        try { nights.push(await run(id)); } catch (e) {
          if (!/complete/.test(e.message)) throw e;
          incomplete.push(id);
        }
      }
    }));
    return { nights: nights.sort((a, b) => a.startedAt - b.startedAt), incomplete };
  }

  return { run, siblings };
}

export const traceUrl = (org, traceId) => `https://${org}.sentry.io/explore/traces/trace/${traceId}/`;
