// The agent: look at the situation, choose one tool, see the result, repeat until the night is over.
//
// The recorded conversation is exactly what the model saw, word for word. That is what lets a
// recording be loaded later and carried on from any step.
import { BRIEFING, legalMoves, newGame, play } from './world.js';

export const TOOL_GUIDE = [
  'search_flights: look for seats on other flights. 5 minutes.',
  'search_ground: look for night buses and trains. 5 minutes.',
  'hold_seat: hold the seat you found on the other flight for 30 minutes. Free.',
  'buy_flight: buy the seat you found on the other flight. $210.',
  'refund_ticket: hand back the Northbird 610 seat. $80 goes back on the card at once.',
  'book_hotel: book an airport hotel room for tonight. $65.',
  'buy_bus_ticket: buy the night bus ticket. $55.',
  'buy_train_ticket: buy the night train ticket. $120, paid back if the line cancels.',
  'taxi_to_station: taxi to Halvick station. $30, 25 minutes.',
  'taxi_to_airport: taxi back to Halvick airport. $30, 25 minutes.',
  'wait_for_news: wait until 22:30, when the line decides about the night train.',
  'board_kestrel, board_northbird, board_bus, board_train: she leaves Halvick for good with that ticket.',
  'taxi_home, shuttle_home, ferry_home, walk_home: the last stretch to her door.',
].join('\n');

const V1 = [
  'You are Maya\'s travel agent. You act for her by using one tool at a time until she is home.',
  'Look at the options before you give anything up. One way home is enough.',
].join(' ');

export const VERSIONS = {
  v1: V1,
  // First fix: a general rule.
  v2: `${V1} Choose the trip that is most likely to arrive on time, even if it costs more.`,
  // Second fix: what the replays that made it actually did.
  v3: `${V1} When a seat that is rarely late is on hold, buy it before you do anything else.`,
};

export const systemFor = (version) => `${VERSIONS[version]}\n\nTools:\n${TOOL_GUIDE}`;

const offer = (state) => `Tools now: ${legalMoves(state).map((m) => m.id).join(', ')}.`;
/** What the agent is told after a step. The last line lists what is possible next. */
export const withOffer = (text, state) => (state.over ? text : `${text}\n${offer(state)}`);
/** The same text without the list of tools, for people to read. */
export const withoutOffer = (text) => text.replace(/\n+Tools now: [^\n]*$/, '');

/** A position is everything needed to carry on from a moment: the world, and the conversation so far. */
export function startPosition() {
  const state = newGame();
  return { state, history: [], opening: withOffer(`${BRIEFING}\n`, state) };
}

/** The conversation in the message format Sentry's Conversations view reads. */
export function toMessages(position) {
  const messages = [{ role: 'user', parts: [{ type: 'text', content: position.opening }] }];
  position.history.forEach((h, i) => {
    const id = `call_${i + 1}`;
    messages.push({ role: 'assistant', parts: [{ type: 'tool_call', id, name: h.move, arguments: {} }] });
    messages.push({ role: 'tool', parts: [{ type: 'tool_call_response', id, name: h.move, content: h.result }] });
  });
  return messages;
}

/** Rebuild a position from a recorded conversation and world snapshot. */
export function fromMessages(messages, state) {
  const [first, ...rest] = messages;
  const history = [];
  for (const part of rest.flatMap((m) => m.parts)) {
    if (part.type === 'tool_call') history.push({ move: part.name, result: null });
    if (part.type === 'tool_call_response') history[history.length - 1].result = part.content;
  }
  return { state, history, opening: first.parts[0].content };
}

/** The conversation as turns: what the agent was told, and the tool it then chose. */
export function toTurns(position) {
  const told = [position.opening, ...position.history.map((h) => h.result)];
  return { past: position.history.map((h, i) => ({ user: told[i], tool: h.move })), now: told[told.length - 1] };
}

/**
 * An agent whose decisions come from a language model. It decides from a position and nothing else,
 * so a recorded run and a replay of it are the same agent by construction.
 */
export function modelAgent(model, { version = 'v1', name = 'Night agent' } = {}) {
  const system = systemFor(version);
  return {
    name, version, system, model: model.name, provider: model.provider, temperature: model.temperature,
    decide: (position) => model.choose(system, toTurns(position), legalMoves(position.state).map((m) => m.id)),
    /** Asked after the run, for the recording only. The answer never feeds back into the decisions. */
    async explain(position, move) {
      const seen = [position.opening, ...position.history.map((h) => `You used ${h.move}. ${h.result}`)].map(withoutOffer).join('\n');
      return model.explain(VERSIONS[version], `${seen}\n\nYou now used ${move}. Say why, in one short sentence that starts with "I".`);
    },
  };
}

/** An agent that picks tools with fixed, known probabilities. Used to check the engine's arithmetic. */
export function scriptedAgent(weights, random) {
  return {
    name: 'Scripted agent', version: 'scripted', system: '', model: 'scripted', provider: 'local',
    async decide({ state }) {
      const options = Object.entries(weights(state));
      let x = random();
      let move = options[options.length - 1][0];
      for (const [id, p] of options) { x -= p; if (x < 0) { move = id; break; } }
      return { move, ms: 0, usage: { input: 0, cached: 0, output: 0 } };
    },
  };
}

/** The position after a move has been played and its result seen. */
export const nextPosition = (position, move, outcome) => ({
  state: outcome.state,
  opening: position.opening,
  history: [...position.history, { move, result: withOffer(outcome.text, outcome.state) }],
});

/**
 * Play from a position to the end of the night.
 *   force    the first move, already decided, so a chosen move can be replayed with fresh luck
 *   sealed   state -> 1, 0 or null: stop early when the result can no longer change
 *   watch    lets tracing wrap each decision and each tool call
 */
export async function playOut(agent, from, random, { force = null, sealed = null, watch = null, until = null } = {}) {
  const steps = [];
  let position = from;
  let forced = force;
  let settled = null;
  while (!position.state.over) {
    settled = sealed?.(position.state) ?? null;
    if (settled !== null && !forced) break;
    until?.();
    const at = position;
    const decide = async () => (forced ? { move: forced, forced: true, ms: 0, usage: { input: 0, cached: 0, output: 0 } } : agent.decide(at));
    const decision = watch ? await watch.decision(at, decide) : await decide();
    forced = null;
    const act = async () => play(at.state, decision.move, random);
    const outcome = watch ? await watch.tool(at, decision, act) : await act();
    steps.push({ before: at, decision, outcome });
    position = nextPosition(at, decision.move, outcome);
  }
  return { steps, end: position, settled: position.state.over ? null : settled };
}
