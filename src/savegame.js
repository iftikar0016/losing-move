// A Sentry trace as a saved game: read the spans of a recorded run, get back every position in it.
import { readFileSync } from 'node:fs';
import { fromMessages } from './agent.js';

const attr = (span, name) => span.attributes?.[name]?.value;

export function readSpans(file) {
  return readFileSync(file, 'utf8').split('\n').filter(Boolean).map((l) => JSON.parse(l));
}

/** Every recorded run found in a list of spans, oldest first. */
export function runsIn(spans) {
  const byTrace = Map.groupBy(spans, (s) => s.trace_id);
  return spans
    .filter((s) => attr(s, 'losing_move.kind') === 'run' && attr(s, 'losing_move.won') !== undefined)
    .map((root) => loadRun(byTrace.get(root.trace_id), root))
    .sort((a, b) => a.startedAt - b.startedAt);
}

/** Rebuild one run. Each step carries the position before it, ready to be played on from. */
export function loadRun(spans, root) {
  const op = (name) => spans
    .filter((s) => attr(s, 'gen_ai.operation.name') === name)
    .sort((a, b) => attr(a, 'losing_move.step') - attr(b, 'losing_move.step'));
  const chats = op('chat');
  const tools = op('execute_tool');
  const expected = attr(root, 'losing_move.steps') ?? chats.length;
  if (chats.length === 0 || chats.length !== tools.length || chats.length !== expected) {
    throw new Error(`Trace ${root.trace_id} is incomplete: ${chats.length} decisions and ${tools.length} tool calls of ${expected}`);
  }
  const steps = chats.map((chat, i) => {
    const state = attr(chat, 'losing_move.state');
    const messages = attr(chat, 'gen_ai.input.messages');
    if (!state || !messages) throw new Error(`Step ${i + 1} of trace ${root.trace_id} has no save point`);
    const tool = tools[i];
    return {
      step: i + 1,
      before: fromMessages(JSON.parse(messages), JSON.parse(state)),
      move: attr(tool, 'gen_ai.tool.name'),
      result: attr(tool, 'gen_ai.tool.call.result'),
      status: tool.status,
      spanId: chat.span_id,
      toolSpanId: tool.span_id,
      ms: Math.round((chat.end_timestamp - chat.start_timestamp) * 1000),
      tokens: { input: attr(chat, 'gen_ai.usage.input_tokens'), output: attr(chat, 'gen_ai.usage.output_tokens') },
    };
  });
  return {
    id: attr(root, 'gen_ai.conversation.id'),
    traceId: root.trace_id,
    rootSpanId: root.span_id,
    startedAt: root.start_timestamp,
    seconds: root.end_timestamp - root.start_timestamp,
    version: attr(root, 'losing_move.version'),
    model: attr(root, 'gen_ai.request.model'),
    temperature: attr(chats[0], 'gen_ai.request.temperature'),
    system: attr(chats[0], 'gen_ai.system_instructions'),
    rules: attr(root, 'losing_move.rules'),
    won: attr(root, 'losing_move.won'),
    homeAt: attr(root, 'losing_move.home_at') ?? null,
    steps,
  };
}
