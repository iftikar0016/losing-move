import { PLACES, TICKETS, clock, legalMoves, play, won } from './world.js';
import { afterMove, best } from './solver.js';

const DID = {
  search_flights: ['Searched other flights', 'Searching other flights'],
  search_ground: ['Searched buses and trains', 'Searching buses and trains'],
  hold_seat: ['Held the last seat', 'Holding the last seat'],
  buy_flight: ['Bought the fast flight', 'Buying the fast flight'],
  refund_ticket: ['Handed back her old seat', 'Handing back her old seat'],
  book_hotel: ['Booked a hotel room', 'Booking a hotel room'],
  buy_bus_ticket: ['Bought the night bus', 'Buying the night bus'],
  buy_train_ticket: ['Bought the night train', 'Buying the night train'],
  taxi_to_station: ['Took a taxi to the station', 'Taking a taxi to the station'],
  taxi_to_airport: ['Took a taxi back to the airport', 'Taking a taxi back to the airport'],
  wait_for_news: ['Waited for the train news', 'Waiting for the train news'],
  board_kestrel: ['Flew at 05:20', 'Flying at 05:20'],
  board_northbird: ['Flew at 06:10', 'Flying at 06:10'],
  board_bus: ['Took the night bus', 'Taking the night bus'],
  board_train: ['Took the night train', 'Taking the night train'],
  taxi_home: ['Took the taxi home', 'Taking the taxi home'],
  shuttle_home: ['Took the shuttle bus', 'Taking the shuttle bus'],
  ferry_home: ['Took the ferry', 'Taking the ferry'],
  walk_home: ['Walked home', 'Walking home'],
};
const NTH = ['', 'first', 'second', 'third', 'fourth', 'fifth', 'sixth', 'seventh', 'eighth', 'ninth', 'tenth'];
const LOOKS = [
  ['#7d4a6b', '#5d3350', 'polygon(0 100%,0 40%,100% 40%,100% 100%)'],
  ['#4d6a8c', '#36506e', 'polygon(0 100%,50% 0,100% 100%)'],
  ['#96584f', '#713e38', 'polygon(0 100%,0 30%,22% 30%,22% 0,40% 0,40% 30%,100% 30%,100% 100%)'],
  ['#5f6b52', '#47523c', 'polygon(0 100%,12% 0,88% 0,100% 100%)'],
  ['#6a568f', '#4d3d6d', 'polygon(0 100%,0 60%,60% 60%,60% 0,86% 0,86% 60%,100% 60%,100% 100%)'],
];
const TAGS = { losing_move: 'The losing move', mistake: 'A mistake', gamble: 'A gamble, lost', bad_luck: 'Bad luck' };
const $ = (id) => document.getElementById(id);
const el = (tag, props = {}, ...kids) => {
  const e = document.createElement(tag);
  for (const [k, v] of Object.entries(props)) {
    if (k === 'on') e.addEventListener('click', v);
    else if (k in e && typeof v !== 'string') e[k] = v;
    else e.setAttribute(k, v);
  }
  e.append(...kids.filter((x) => x !== null && x !== undefined && x !== false));
  return e;
};
const pct = (x) => `${Math.round(100 * x)}%`;
const of = (o) => `${o.wins} of ${o.n}`;

let data; let night; let picked = 1; let game = null;

// The same windows light up every time: a fixed shuffle per building.
function order(n, seed) {
  const a = Array.from({ length: n }, (_, i) => i);
  let x = seed * 7919 + 17;
  for (let i = n - 1; i > 0; i--) { x = (x * 1103515245 + 12345) % 2147483648; const j = x % (i + 1); [a[i], a[j]] = [a[j], a[i]]; }
  return a;
}

function building(i) {
  const s = night.steps[i];
  const { wins, n } = s.before;
  const could = Math.max(0, Math.round(s.best * n) - wins);
  const spots = order(n, i + 1);
  const kind = Array(n).fill('');
  spots.forEach((spot, k) => { if (k < wins) kind[spot] = 'lit'; else if (k < wins + could) kind[spot] = 'could'; });
  const [wall, roof, shape] = LOOKS[i % LOOKS.length];
  const walls = el('span', { class: 'walls', style: `--wall:${wall};--roof:${roof};--shape:${shape}` },
    ...kind.map((k) => el('i', { class: `w ${k}` })));
  const fatal = night.losingMove?.decisive && night.losingMove.step === i;
  const where = i === 0 ? 'At the start' : `After step ${i}, ${DID[night.steps[i - 1].move][0].toLowerCase()}`;
  return el('button', {
    class: `house${fatal ? ' fatal' : ''}`, 'aria-pressed': String(picked === i), on: () => pick(Math.max(1, i)),
    'aria-label': `${where}: ${of(s.before)} replays got Maya home. A perfect player: ${pct(s.best)}.`,
  }, el('span', { class: 'count' }, String(wins), el('small', {}, ` of ${n}`)), walls, el('span', { class: 'when' }, clock(s.state.t)));
}

function cottage(state) {
  const lit = state.won;
  const t = document.createElement('template');
  t.innerHTML = `<svg viewBox="0 0 120 130" aria-hidden="true">
    <path d="M0 130V98q30-16 62-13t58 6v39z" fill="#6b7a52"/>
    <path d="M22 62h70v46H22z" fill="#f0dcc4"/><path d="M78 62h14v46H78z" fill="#cfae98"/>
    <path d="M12 64 57 26l45 38z" fill="#a4483f"/><path d="M57 26l45 38H88L57 26z" fill="#833630"/>
    <path d="M32 76h16v15H32zM68 76h16v15H68z" fill="${lit ? '#fff0b3' : '#4b3a52'}"/><path d="M52 78h13v30H52z" fill="${lit ? '#fff0b3' : '#5c3b36'}"/>
    <path d="M66 92q14-14 24-34" stroke="#5c3b36" stroke-width="1.2" fill="none"/>
    <path d="M91 58c-9-3-13-11-11-19 2-7 9-10 15-8s10 9 7 16c-2 6-6 10-11 11z" fill="#ff7a62"/><path d="M85 40c1-4 4-6 7-6" stroke="#ffd2c6" stroke-width="2" fill="none" stroke-linecap="round"/>
  </svg>`;
  return el('button', {
    class: 'house cottage', 'aria-pressed': String(picked === night.steps.length), on: () => pick(night.steps.length),
    'aria-label': `Home. ${state.label}`,
  }, t.content.firstChild, el('span', { class: 'when' }, state.time));
}

function drawStreet() {
  const end = { won: night.won, time: night.homeAt ?? 'never', label: night.homeAt ? `Maya got home at ${night.homeAt}.` : 'Maya never got home.' };
  $('street').replaceChildren(...night.steps.map((_, i) => building(i)), cottage(end));
}

function drawBoard() {
  $('trace').textContent = night.traceId;
  if (night.url) $('trace').href = night.url;
  $('board').replaceChildren(...night.steps.map((s, i) => {
    const last = i === night.steps.length - 1;
    const after = last ? (night.homeAt ? `home ${night.homeAt}` : 'not home') : of(s.after);
    const tag = TAGS[s.verdict] ? el('span', { class: `tag ${s.verdict}` }, TAGS[s.verdict]) : null;
    return el('li', {}, el('button', { 'aria-pressed': String(picked === s.step), on: () => pick(s.step) },
      el('time', {}, clock(s.state.t)),
      el('span', {}, el('b', {}, DID[s.move][0]), el('code', {}, `execute_tool ${s.move}`), tag && el('br'), tag),
      el('span', { class: 'ok' }, s.status),
      el('span', { class: 'odds' }, after)));
  }));
}

function facts(state) {
  const row = (k, v, long) => el('div', {}, el('dt', {}, k), el('dd', long ? { class: 'long' } : {}, v));
  const tickets = [...state.tickets.map((x) => TICKETS[x]), ...(state.hold !== null ? [`Kestrel 88 on hold until ${clock(state.hold)}`] : [])];
  return el('dl', { class: 'facts' },
    row('Time', clock(state.t)), row('Card', `$${state.cash}`),
    row(PLACES[state.place].replace(/^./, (c) => c.toUpperCase()), tickets.join(', ') || 'No ticket', true));
}

const swing = (label, tally, bad, text) => el('div', {}, el('dt', {}, label),
  el('dd', { class: bad ? 'down' : '' }, text ?? String(tally.wins), !text && el('small', {}, ` of ${tally.n}`)));

/* From this moment, how did the replays end, by the move they chose next? */
const ways = (s) => el('div', { class: 'ways' }, el('h3', {}, 'What the replays did next'),
  ...s.byMove.map((m) => el('div', { class: `way${m.move === s.move && s.verdict !== 'bad_luck' ? ' taken' : ''}` },
    el('span', {}, DID[m.move][0], m.move === s.move && el('small', {}, ' (this night)')),
    el('b', {}, `${m.wins} of ${m.n} home`),
    el('i', { class: 'bar' }, el('i', { style: `width:${(100 * m.wins) / m.n}%` })))));

function drawStep() {
  const s = night.steps[picked - 1];
  const last = picked === night.steps.length;
  const lm = night.losingMove?.confirmed && night.losingMove.step === picked ? night.losingMove : null;
  const gambled = s.verdict === 'gamble';
  const down = s.after.odds < s.before.odds - 0.1;
  const notes = [];
  if (lm) {
    notes.push(el('p', {}, `${lm.decisive ? 'This is the losing move.' : 'This was a mistake, though not what lost the night.'} Measured again with ${lm.before.n} new replays on each side, ${lm.before.wins} got home before this choice and ${lm.after.wins} after it.`));
    if (gambled) notes.push(el('p', {}, 'Then the luck ran out too.'));
    if (!last && night.steps[picked].best > 0.5) notes.push(el('p', {}, `The night was not lost for everyone. From here a perfect player still gets her home ${pct(night.steps[picked].best)} of the time.`));
  } else if (s.verdict === 'bad_luck') notes.push(el('p', {}, `The choice was sound: ${s.chosen.wins === s.chosen.n ? `all ${s.chosen.n}` : of(s.chosen)} replays that made it got home. This time the world said no.`));
  else if (s.verdict === 'already_lost' && last && s.best > 0.5) notes.push(el('p', {}, `This looks like the mistake, and a perfect player would not make it. But by now this agent almost always does: it was already lost.`));
  else if (s.verdict === 'already_lost') notes.push(el('p', {}, 'Nothing went wrong here. The run was already lost.'));
  else notes.push(el('p', {}, s.after.odds > s.before.odds + 0.1 ? 'A good step. The odds went up.' : 'The odds stayed about the same.'));

  const next = night.steps[picked];
  const canGoOn = next && next.best > 0;
  const turning = ['losing_move', 'mistake', 'gamble', 'bad_luck'].includes(s.verdict) && s.byMove.length > 1;
  $('side').replaceChildren(...[
    el('h2', {}, `Step ${picked}: ${DID[s.move][0]}`),
    el('p', { class: 'quiet' }, s.result),
    el('dl', { class: 'swing' },
      swing('Before', s.before),
      Math.abs(s.luck) > 0.001 && !last && swing('After the choice', s.chosen, s.chosen.odds < s.before.odds - 0.1),
      last ? swing('In the end', null, !night.won, night.homeAt ?? 'never home')
        : swing(Math.abs(s.luck) > 0.001 ? 'After what happened' : 'After', s.after, down)),
    ...notes,
    turning && ways(s),
    s.why && el('blockquote', {}, el('cite', {}, 'Asked afterwards why, the agent said'), s.why),
    canGoOn && el('button', { class: 'go', on: () => start(picked) }, lm ? 'Take over from here. Can you save it?' : 'Take over from here'),
    el('button', { class: canGoOn ? 'go plain' : 'go', on: () => start(picked - 1) }, 'Go back and play this step yourself'),
  ].filter(Boolean));
}

/* Playing on: the same rules the agent had, with fresh luck. */
function start(i) {
  const s = night.steps[i];
  game = { from: i, back: picked, state: structuredClone(s.state), text: i === 0 ? 'Maya is stuck at Halvick airport. Get her home by 08:00.' : night.steps[i - 1].result, log: [], since: performance.now() };
  drawGame();
  $('side').scrollIntoView({ block: 'nearest', behavior: matchMedia('(prefers-reduced-motion:reduce)').matches ? 'auto' : 'smooth' });
}

function move(id) {
  const before = game.state;
  const o = play(before, id, Math.random);
  const cost = best(before).odds - afterMove(before, id, (x) => best(x).odds);
  const now = performance.now();
  game.log.push({ id, cost, t: before.t, text: o.text, ms: Math.round(now - game.since) });
  game.since = now;
  game.state = o.state;
  game.text = o.text;
  drawGame();
  if (game.state.over) report(game);
}

/* Send the finished game to the server, which checks it and traces it next to the agent's runs. */
async function report({ from, log }) {
  const step = from + 1;
  try {
    const res = await fetch('takeover', { method: 'POST', body: JSON.stringify({ id: night.id, step, moves: log.map((l) => ({ move: l.id, text: l.text, ms: l.ms })) }) });
    if (!res.ok) return;
    const { played, saved } = await res.json();
    const line = $('people');
    if (line) line.textContent = `People who took over at this moment: ${saved} of ${played} got her home.`;
  } catch { /* no server, no tally: the game itself still works */ }
}

function drawGame() {
  const { state, from, back } = game;
  const agent = night.steps[from].before;
  const list = el('ol', { class: 'log' }, ...game.log.map((l) => el('li', {}, `${clock(l.t)}  ${DID[l.id][0]}`)));
  if (state.over) {
    const good = won(state);
    const worst = game.log.reduce((a, b) => (b.cost > a.cost ? b : a), { cost: 0 });
    drawStreet();
    if (good) $('street').lastChild.replaceWith(cottage({ won: true, time: clock(state.homeAt), label: `You got her home at ${clock(state.homeAt)}.` }));
    $('side').replaceChildren(...[
      el('h2', { 'aria-live': 'polite' }, good ? `You got Maya home at ${clock(state.homeAt)}` : state.homeAt !== null ? `Maya got home at ${clock(state.homeAt)}` : 'Maya never left Halvick'),
      el('p', {}, good ? 'Her daughter\'s sixth birthday starts with Mum at the table.' : 'Breakfast was at 08:00. The balloon is still on the door.'),
      el('p', {}, `From the same moment, the agent got her home in ${of(agent)} replays.`),
      el('p', { id: 'people' }),
      !good && worst.cost >= 0.1 && el('p', {}, `Your losing move, at ${clock(worst.t)}: ${DID[worst.id][1].toLowerCase()}. It cost you ${Math.round(100 * worst.cost)} points of a perfect player's odds.`),
      !good && worst.cost < 0.1 && el('p', {}, 'You made no big mistake. That was bad luck.'),
      list,
      el('button', { class: 'go', on: () => start(from) }, 'Try again from here'),
      el('button', { class: 'go plain', on: () => pick(back) }, 'Back to the trace'),
    ].filter(Boolean));
    return;
  }
  const said = el('p', { class: 'said', 'aria-live': 'polite' }, game.text.replace(/ (Now \d\d:\d\d at|Card:).*$/, ''));
  $('side').replaceChildren(...[
    el('h2', {}, game.log.length ? 'What next?' : 'You take over'), said, facts(state),
    el('div', { class: 'moves' }, ...legalMoves(state).map((m) => el('button', { on: () => move(m.id) }, m.label))),
    el('button', { class: 'go plain', on: () => pick(back) }, 'Stop and go back to the trace'),
    game.log.length > 0 && list,
  ].filter(Boolean));
}

function pick(step) { picked = step; game = null; drawStreet(); drawBoard(); drawStep(); }

function open(i) {
  night = data.runs[i];
  const lm = night.losingMove?.decisive ? night.losingMove : null;
  const unlucky = night.steps.find((s) => s.verdict === 'bad_luck' || s.verdict === 'gamble');
  if (lm) {
    const step = night.steps[lm.step - 1];
    const after = night.steps[lm.step];
    $('headline').textContent = `Every step said ok. The ${NTH[lm.step]} one lost the night.`;
    $('finding').textContent = [
      `Before the agent chose it, ${of(lm.before)} fresh replays got Maya home. After, ${of(lm.after)}.`,
      step.luck <= -0.1 ? 'Then luck took the rest.' : '',
      after && after.best > 0.5 ? `The night could still be saved: a perfect player gets her home ${pct(after.best)} of the time from there.` : '',
    ].join(' ');
  } else if (unlucky) {
    $('headline').textContent = unlucky.verdict === 'gamble' ? 'The agent took a gamble, and lost it.' : 'No single choice lost this night. Luck did.';
    const { wins, n } = unlucky.chosen;
    $('finding').textContent = wins === n
      ? `${DID[unlucky.move][1]} got Maya home in all ${n} replays. This night was the rare exception.`
      : `${DID[unlucky.move][1]} still got Maya home in ${wins} of ${n} replays. This was one of the others.`;
  } else {
    $('headline').textContent = 'No single step lost this night.';
    $('finding').textContent = 'The odds slipped a little at a time. No one move stood out when it was measured again.';
  }
  [...$('nights').children].forEach((b, j) => b.setAttribute('aria-pressed', String(i === j)));
  pick(lm?.step ?? unlucky?.step ?? 1);
}

const reply = await fetch('data.json');
if (!reply.ok) {
  $('headline').textContent = 'No night has been replayed yet.';
  $('finding').textContent = 'Record some nights with "npm run record", then find their losing moves with "npm run analyse".';
  throw new Error('No analysis to show');
}
data = await reply.json();
$('nights').replaceChildren(...data.runs.map((r, i) => el('button', { on: () => open(i) }, `Night ${i + 1}${r.alike > 1 ? ` (${r.alike} alike)` : ''}`)));
const off = data.check.filter((c) => !c.agree);
$('check').textContent = off.length
  ? `Do not trust this page yet: at ${off.length} of ${data.check.length} moments the replays do not behave like the recorded nights, so they are not the same agent.`
  : `Self-check passed: at all ${data.check.length} moments that at least ten recorded nights went through, the replays ended the way the recordings did.`;
$('check').classList.toggle('bad', off.length > 0);
$('small').textContent = `These are real runs. The agent is ${data.model === 'apple-on-device' ? 'the language model that ships with macOS' : data.model}, and it got Maya home in ${data.won} of ${data.nights} recorded nights. The storm, the prices and the traps are invented. A perfect player's odds can be shown only because this world is small enough to solve exactly; a real agent would have replays alone.`;
/* Did the fix work? Every recorded night before and after each attempt, one window each. */
const fixed = await fetch('fix.json');
if (fixed.ok) {
  const { before, tries } = await fixed.json();
  const share = (s) => pct(s.wins / s.n);
  const terrace = (s, seed) => {
    const lit = new Set(order(s.n, seed).slice(0, s.wins));
    return el('div', { class: 'terrace', role: 'img', 'aria-label': `${of(s)} nights home in time` }, ...Array.from({ length: s.n }, (_, i) => el('i', { class: `w ${lit.has(i) ? 'lit' : ''}` })));
  };
  const result = (t) => `${t.change >= 0 ? 'Up' : 'Down'} ${Math.abs(Math.round(100 * t.change))} points, 95% interval ${Math.round(100 * t.low)} to ${Math.round(100 * t.high)}. ${{ better: 'A real improvement.', worse: 'Worse.', unclear: 'Too close to call.' }[t.verdict]}`;
  const last = tries[tries.length - 1];
  const title = { better: `The fix took it from ${share(before)} to ${share(last)}`, worse: 'The fix made it worse', unclear: 'The fix made no clear difference' }[last.verdict];
  $('fix').append(el('div', { class: 'wrap' }, el('h2', {}, title),
    el('p', {}, 'Each window is a new night, not a replay.'),
    el('div', {}, el('p', {}, el('b', {}, 'Before'), ` ${of(before)} nights home in time`), terrace(before, 1)),
    ...tries.map((t, i) => el('div', {},
      el('p', {}, el('b', {}, tries.length > 1 ? `${NTH[i + 1].replace(/^./, (c) => c.toUpperCase())} try` : 'After'), ` ${of(t)} nights home in time`),
      el('p', { class: 'told' }, `Told: \u201c${t.added}\u201d`),
      terrace(t, i + 2),
      el('p', { class: 'quiet' }, result(t))))));
  $('fix').hidden = false;
}
open(Math.max(0, data.runs.findIndex((r) => r.losingMove?.decisive))); // start with a night that has a losing move
