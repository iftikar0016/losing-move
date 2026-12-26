# Losing Move

Load a failed agent run from its Sentry trace like a saved game, find the step that lost it, and play on from there.

A trace holds what an agent saw before every decision. So each step can be replayed: the same agent carries on from that exact moment, many times, with fresh luck. The share of replays that still succeed is the win chance at that step. Where it collapses is the losing move, even when every span says `ok`.

This is a prototype for the [Sentry Agent Tracing Challenge](https://dev.to/challenges/sentry-2026-12-02). Watch the [100-second film](https://youtu.be/_-fhnhtBv4M), or read [how it was made](VIDEO.md).

## Run it

Needs macOS 27 with Apple Intelligence on, the Xcode command line tools, and Node 22 or later. The agent runs on the language model that ships with macOS, so there is no key and no bill.

```
npm install
npm run build:model
npm test

npm run record      # the agent plays a batch of nights, each one a Sentry trace
npm run analyse     # replays one night for each different way of losing
npm run web         # http://localhost:4173
```

To test a change to the agent, add a version in `src/agent.js`, then:

```
npm run record -- --version v3 --seed 13 --runs 120 --seconds 420 --out runs/v3.jsonl
npm run compare -- runs/v1.jsonl runs/v2.jsonl runs/v3.jsonl
```

The first file is the nights before the fix. Every attempt after it is shown, including those that did not help.

New nights are added to the file they are recorded in. If you change the rules in `src/world.js`, move the old files out of `runs/` first, or old and new nights will be mixed.

## With Sentry

Put these in a `.env` file:

```
SENTRY_DSN=...
SENTRY_ORG=your-org
SENTRY_PROJECT=your-project
```

Every run, replay, verdict and visitor is then sent to Sentry as well as written to `runs/`. To replay a run straight from Sentry, sign in once with the [`sentry` command](https://cli.sentry.dev) and give a trace ID:

```
npm run analyse -- --trace 0123456789abcdef0123456789abcdef
```

Nothing local is needed. The run is rebuilt from its trace, and the other nights by the same agent are found in Sentry for the self-check. A run is refused if its trace is incomplete, or if the model, the instructions or the world changed since. New traces take a minute or two to appear.

## How it works

| File | What it does |
|---|---|
| `src/world.js` | Every rule of the night, with exact probabilities. Used by the agent, the engine, the solver and the browser. |
| `src/agent.js` | The agent. It decides from the written conversation and nothing else. |
| `src/tracing.js` | Sentry spans for runs, replays, verdicts and visitors. |
| `src/savegame.js` | Turns the spans of a run back into positions that can be played on. |
| `src/sentry.js` | Finds and loads recorded runs in Sentry. |
| `src/engine.js` | Replays, win chances, the losing move, and the self-check. |
| `src/solver.js` | Exact odds for perfect play, and for scripted players in the tests. |
| `src/takeover.js` | Checks a visitor's game against the rules before it is traced. |
| `web/` | The street, the trace, and playing on yourself. |

## What keeps it honest

- **Replays must be the same agent.** An early version kept a live session while recording and rebuilt the conversation for replays. The words were identical, the choices were not. Now every decision, recorded or replayed, goes through the same code, and a self-check compares replays with the recorded nights.
- **A suspect is measured twice.** With several steps, one will look bad by chance. The worst step counts only if new replays agree.
- **Bad luck is not a mistake.** Replaying from the moment after the choice, before the world answers, separates the two.
- **The engine is tested against the truth.** The world is small enough to compute exact odds for a scripted player. Over 400 lost nights, 328 of 334 confirmed mistakes were exactly the worst step, 6 of 335 big mistakes were missed, and 1 of 42 nights without a real mistake raised a false alarm. Run `npm run accuracy` to repeat it.

## Limits

- The storm, the prices and the traps are invented. The agent's behaviour in that world is real.
- Replaying needs a world that can be rewound. Here it is a simulation; for a real agent, tools would need recorded or sandboxed versions.
- "A perfect player" can be shown only because this world can be solved exactly.
- Sentry keeps traces for 30 days, so older runs can only be loaded from local files.

## Credits

Re-running agents to find causes is not new. [causal-agent-replay](https://github.com/jaineet17/causal-agent-replay) and [Trajectory Causal Attribution](https://github.com/krishddd/Trajectory_Causal_Attribution) do it for whole runs, and [Lineup](https://dev.to/golazo/my-agents-traces-were-all-green-so-i-put-every-step-in-a-police-lineup-1j6n) does it for single decisions from Sentry traces. No code is reused from them.
