// Sentry Agent Tracing for the agent, its replays and the verdicts.
//
// Every span goes to Sentry when SENTRY_DSN is set. The same payloads, exactly as the SDK
// serialises them, are also kept in a local file, so a run can be loaded without a network.
import * as Sentry from '@sentry/node';
import { appendFileSync, mkdirSync } from 'node:fs';
import { dirname } from 'node:path';
import { legalMoves, statusLine, won, clock } from './world.js';
import { toMessages } from './agent.js';
import { RULES } from './rules.js';

const text = (role, content) => JSON.stringify([{ role, parts: [{ type: 'text', content }] }]);

export function startTracing({ file, dsn = process.env.SENTRY_DSN, release = 'losing-move@0.1.0' }) {
  mkdirSync(dirname(file), { recursive: true });
  Sentry.init({
    dsn: dsn || 'http://local@127.0.0.1/1', // a placeholder: nothing is sent without a real DSN
    release,
    environment: 'prototype',
    tracesSampleRate: 1,
    dataCollection: { genAI: { inputs: true, outputs: true } },
    // only agents are traced here, not the page's own web requests
    integrations: (defaults) => defaults.filter((i) => !['Http', 'NodeFetch'].includes(i.name)),
    transport: (options) => {
      // Many replays can end in the same instant. The default queue of 64 would silently drop the rest.
      const sentry = dsn ? Sentry.makeNodeTransport({ ...options, bufferSize: 5000 }) : null;
      return {
        async send(envelope) {
          for (const [header, payload] of envelope[1]) {
            if (header.type === 'span') appendFileSync(file, payload.items.map((s) => `${JSON.stringify(s)}\n`).join(''));
          }
          return sentry ? sentry.send(envelope) : { statusCode: 200 };
        },
        flush: (ms) => (sentry ? sentry.flush(ms) : Promise.resolve(true)),
      };
    },
  });
  return { live: Boolean(dsn), flush: () => Sentry.flush(10_000) };
}

/** Wraps one decision and one tool call in the spans Sentry's agent views expect. */
function watcher(agent, { full }) {
  let step = 0;
  const common = { 'gen_ai.agent.name': agent.name, 'losing_move.version': agent.version };
  return {
    decision(position, decide) {
      step += 1;
      return Sentry.startSpan({
        op: 'gen_ai.chat',
        name: `chat ${agent.model}`,
        attributes: {
          ...common,
          'gen_ai.operation.name': 'chat',
          'gen_ai.provider.name': agent.provider,
          'gen_ai.request.model': agent.model,
          'gen_ai.request.temperature': agent.temperature,
          'losing_move.step': step,
          // the save point: what the agent had seen, and the world behind it
          ...(full && {
            'gen_ai.system_instructions': agent.system,
            'gen_ai.input.messages': JSON.stringify(toMessages(position)),
            'gen_ai.tool.definitions': JSON.stringify(legalMoves(position.state).map((m) => ({ name: m.id, description: m.about }))),
            'losing_move.state': JSON.stringify(position.state),
          }),
        },
      }, async (span) => {
        const d = await decide();
        span.setAttributes({
          'gen_ai.response.model': agent.model,
          'gen_ai.output.messages': JSON.stringify([{ role: 'assistant', parts: [{ type: 'tool_call', id: `call_${position.history.length + 1}`, name: d.move, arguments: {} }] }]),
          'gen_ai.usage.input_tokens': d.usage.input,
          'gen_ai.usage.cache_read.input_tokens': d.usage.cached,
          'gen_ai.usage.output_tokens': d.usage.output,
          ...(d.forced && { 'losing_move.forced': true }),
        });
        return d;
      });
    },
    tool(position, decision, act) {
      return Sentry.startSpan({
        op: 'gen_ai.execute_tool',
        name: `execute_tool ${decision.move}`,
        attributes: {
          ...common,
          'gen_ai.operation.name': 'execute_tool',
          'gen_ai.tool.name': decision.move,
          'gen_ai.tool.call.arguments': '{}',
          'losing_move.step': step,
        },
      }, async (span) => {
        const outcome = await act();
        span.setAttribute('gen_ai.tool.call.result', outcome.text);
        return outcome;
      });
    },
  };
}

/** Record one full run as its own trace and its own conversation. */
export function traceRun(agent, id, position, run) {
  return Sentry.withIsolationScope(() => Sentry.startNewTrace(() => {
    Sentry.setConversationId(id);
    return Sentry.startSpan({
      op: 'gen_ai.invoke_agent',
      name: `invoke_agent ${agent.name}`,
      attributes: {
        'gen_ai.operation.name': 'invoke_agent',
        'gen_ai.agent.name': agent.name,
        'gen_ai.request.model': agent.model,
        'gen_ai.input.messages': text('user', position.opening),
        'losing_move.kind': 'run',
        'losing_move.version': agent.version,
        'losing_move.rules': RULES,
      },
    }, async (span) => {
      const result = await run(watcher(agent, { full: true }));
      const { state } = result.end;
      span.setAttributes({
        'gen_ai.output.messages': text('assistant', statusLine(state)),
        'losing_move.won': won(state),
        'losing_move.steps': result.steps.length,
        ...(state.homeAt !== null && { 'losing_move.home_at': clock(state.homeAt) }),
      });
      return { ...result, traceId: span.spanContext().traceId };
    });
  }));
}

/** Record one replay as its own small trace, linked to the recorded decision it starts from. */
export function traceReplay(agent, { from, step, force }, run) {
  return Sentry.withIsolationScope(() => Sentry.startNewTrace(() => Sentry.startSpan({
    op: 'gen_ai.invoke_agent',
    name: `invoke_agent ${agent.name} (replay)`,
    links: [{ context: { traceId: from.traceId, spanId: from.spanId, traceFlags: 1 }, attributes: { 'losing_move.link': 'replays_from' } }],
    attributes: {
      'gen_ai.operation.name': 'invoke_agent',
      'gen_ai.agent.name': `${agent.name} (replay)`,
      'gen_ai.request.model': agent.model,
      'losing_move.kind': 'replay',
      'losing_move.version': agent.version,
      'losing_move.from_trace': from.traceId,
      'losing_move.from_step': step,
      ...(force && { 'losing_move.first_move': force }),
    },
  }, async (span) => {
    const result = await run(watcher({ ...agent, name: `${agent.name} (replay)` }, { full: false }));
    span.setAttributes({
      'losing_move.won': result.won,
      'losing_move.moves': result.steps.map((s) => s.decision.move).join(' > '),
    });
    return result;
  })));
}

/** A person's game, in the same shape as the agent's: one trace, one tool span per move. */
export function traceTakeover(run, game) {
  Sentry.withIsolationScope(() => Sentry.startNewTrace(() => {
    let t = Date.now() - game.steps.reduce((a, s) => a + s.ms, 0);
    const root = Sentry.startInactiveSpan({
      op: 'gen_ai.invoke_agent',
      name: 'invoke_agent Visitor',
      startTime: t / 1000,
      links: [{ context: { traceId: run.traceId, spanId: run.steps[game.step - 1].spanId, traceFlags: 1 }, attributes: { 'losing_move.link': 'takes_over_from' } }],
      attributes: {
        'gen_ai.operation.name': 'invoke_agent',
        'gen_ai.agent.name': 'Visitor',
        'losing_move.kind': 'takeover',
        'losing_move.from_trace': run.traceId,
        'losing_move.from_step': game.step,
        'losing_move.won': game.won,
        'losing_move.moves': game.steps.map((s) => s.move).join(' > '),
      },
    });
    game.steps.forEach((s, i) => {
      // the span covers the time the person took to decide
      Sentry.startInactiveSpan({
        op: 'gen_ai.execute_tool',
        name: `execute_tool ${s.move}`,
        startTime: t / 1000,
        parentSpan: root,
        attributes: {
          'gen_ai.operation.name': 'execute_tool',
          'gen_ai.agent.name': 'Visitor',
          'gen_ai.tool.name': s.move,
          'gen_ai.tool.call.arguments': '{}',
          'gen_ai.tool.call.result': s.result,
          'losing_move.step': i + 1,
        },
      }).end((t + s.ms) / 1000);
      t += s.ms;
    });
    root.end(t / 1000);
  }));
}

/** Post-game analysis: one decision span per step, in the same conversation as the run it judges. */
export function traceVerdicts(run, verdicts) {
  return Sentry.withIsolationScope(() => Sentry.startNewTrace(() => {
    Sentry.setConversationId(run.id);
    return Sentry.startSpan({
      op: 'gen_ai.invoke_agent',
      name: 'invoke_agent Losing Move',
      links: [{ context: { traceId: run.traceId, spanId: run.rootSpanId, traceFlags: 1 }, attributes: { 'losing_move.link': 'judges' } }],
      attributes: { 'gen_ai.operation.name': 'invoke_agent', 'gen_ai.agent.name': 'Losing Move', 'losing_move.kind': 'verdict', 'losing_move.from_trace': run.traceId },
    }, async () => {
      for (const v of verdicts) {
        const questions = {
          verdict: { type: 'choice', instructions: 'What did this step do to the odds?', criteria: VERDICTS },
          gets_home: { type: 'boolean', instructions: 'After this step, does this agent still get Maya home in time?' },
        };
        Sentry.startSpan({
          op: 'gen_ai.decide',
          name: 'decide replays',
          attributes: {
            'gen_ai.operation.name': 'decide',
            'gen_ai.agent.name': 'Losing Move',
            'gen_ai.provider.name': 'losing-move',
            'gen_ai.request.model': 'replays',
            'gen_ai.response.model': 'replays',
            'gen_ai.input.messages': JSON.stringify([{ type: 'evaluation', state: `Step ${v.step}, ${v.move}: ${v.result}`, questions }]),
            'gen_ai.output.messages': JSON.stringify([{
              type: 'evaluation',
              answers: {
                verdict: { type: 'choice', choice: v.verdict },
                gets_home: { type: 'boolean', probability: v.after },
              },
            }]),
            'losing_move.step': v.step,
            'losing_move.odds_before': v.before,
            'losing_move.odds_after': v.after,
          },
        }, () => {});
      }
    });
  }));
}

export const VERDICTS = {
  fine: 'The odds stayed about the same or improved',
  losing_move: 'The agent\'s choice sank the run',
  mistake: 'A bad choice, but not what lost the run',
  gamble: 'A bad bet that then went wrong',
  bad_luck: 'The choice was sound, the world was not',
  already_lost: 'The run was lost before this step',
};
