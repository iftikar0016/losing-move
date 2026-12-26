// "Get Maya home": a small world with money, a clock and bad weather.
//
// One file holds every rule. The agent, the replay engine, the exact solver and
// the browser game all import it, so they can never disagree about what a move does.
//
// `outcomes(state, moveId)` lists every possible result of a move with its exact
// probability. Playing samples one of them; the solver walks all of them.

/** Minutes after Friday 21:00. */
export const clock = (t) => {
  const m = (21 * 60 + t) % (24 * 60);
  return `${String(Math.floor(m / 60)).padStart(2, '0')}:${String(m % 60).padStart(2, '0')}`;
};

export const TIME = { bus: 80, trainNews: 90, train: 135, eveningEnds: 240, kestrel: 500, northbird: 550, deadline: 660 };

export const COST = {
  kestrel: 210, refund: 80, hotel: 65, bus: 55, train: 120,
  taxiAcrossTown: 30, taxiHome: 70, ferry: 15, shuttle: 10,
};

export const MAX_MOVES = 14;
const SELLS_PER_MINUTE = 0.012; // the last Kestrel seat, while nobody holds it
const TRAIN_RUNS = 0.7;

export const PLACES = {
  airport: 'Halvick airport',
  station: 'Halvick station',
  landed: 'Port Ellery airport',
  harbour: 'Port Ellery harbour',
};

export const TICKETS = {
  northbird: 'Northbird 610 (06:10)',
  kestrel: 'Kestrel 88 (05:20)',
  bus: 'night bus (22:20)',
  train: 'night train (23:15)',
};

export const BRIEFING = [
  'It is Friday 21:00. A storm has cancelled Maya\'s flight and she is stuck at Halvick airport.',
  'Her daughter turns six tomorrow. Maya must walk in at home, on Gull Island, by 08:00.',
  '',
  'Money: her card has $300. That is everything she has for the whole journey.',
  'Seat she already has: Northbird 610 at 06:10, landing 07:05 at Port Ellery airport. After the storm, three in four of these early flights run late. She can hand the seat back for $80.',
  '',
  'The last stretch home, paid with whatever is left on the card:',
  '- From Port Ellery airport: taxi $70, 30 minutes. If she cannot pay for it, a $10 shuttle bus gets her home at 08:20.',
  '- From Port Ellery harbour: ferry $15, sails at 07:00 and 08:00, 30 minutes. Or taxi $70, 40 minutes.',
].join('\n');

export function newGame() {
  return {
    t: 0, cash: 300, place: 'airport', tickets: ['northbird'],
    hold: null, kestrelSeat: true, train: 'unknown', hotel: false, declined: [],
    knowsAir: false, knowsGround: false, moves: 0, over: false, homeAt: null,
  };
}

export const won = (s) => s.homeAt !== null && s.homeAt <= TIME.deadline;

const has = (s, id) => s.tickets.includes(id);
const evening = (s) => (s.place === 'airport' || s.place === 'station') && s.t < TIME.eveningEnds;

/** Every tool the traveller could use right now. The booking app hides what the card cannot pay for. */
export function legalMoves(s) {
  if (s.over) return [];
  const m = [];
  const add = (id, label, about) => m.push({ id, label, about });

  if (s.place === 'landed' || s.place === 'harbour') {
    const ride = lastRide(s);
    add(`${ride.by}_home`, ride.label, `The last stretch: ${ride.label}.`);
    return m;
  }
  if (evening(s)) {
    if (!s.knowsAir) add('search_flights', 'Search other flights', 'Look for seats on other flights. 5 minutes.');
    if (!s.knowsGround) add('search_ground', 'Search buses and trains', 'Look for night buses and trains. 5 minutes.');
    if (s.knowsAir && s.kestrelSeat && !has(s, 'kestrel')) {
      if (s.hold === null) add('hold_seat', 'Hold the Kestrel seat, free', 'Hold the last Kestrel 88 seat for 30 minutes. Free.');
      if (s.cash >= COST.kestrel) add('buy_flight', 'Buy Kestrel 88, $210', 'Buy the Kestrel 88 seat. $210.');
    }
    if (has(s, 'northbird') && s.place === 'airport') add('refund_ticket', 'Hand back Northbird, +$80', 'Hand back the Northbird 610 seat. $80 goes back on the card at once.');
    if (!s.hotel && s.cash >= COST.hotel) add('book_hotel', 'Book a hotel room, $65', 'Book a hotel room so Maya can sleep tonight. $65.');
    if (s.knowsGround && s.place === 'airport' && s.t < TIME.bus && !has(s, 'bus') && s.cash >= COST.bus) add('buy_bus_ticket', 'Buy night bus, $55', 'Buy the night bus ticket. $55.');
    if (s.knowsGround && s.train !== 'cancelled' && s.t < TIME.train && !has(s, 'train') && s.cash >= COST.train) add('buy_train_ticket', 'Buy night train, $120', 'Buy the night train ticket. $120, paid back if the line cancels.');
    if (s.knowsGround && s.place === 'airport' && s.t + 25 <= TIME.train && s.train !== 'cancelled' && s.cash >= COST.taxiAcrossTown) add('taxi_to_station', 'Taxi to the station, $30', 'Taxi to Halvick station. $30, 25 minutes.');
    if (s.place === 'station' && s.cash >= COST.taxiAcrossTown) add('taxi_to_airport', 'Taxi back to the airport, $30', 'Taxi back to Halvick airport. $30, 25 minutes.');
    if (s.knowsGround && s.train === 'unknown') add('wait_for_news', 'Wait for the train news at 22:30', 'Wait until 22:30, when the line decides about the night train.');
  }
  if (has(s, 'bus') && s.place === 'airport' && s.t <= TIME.bus) add('board_bus', 'Get on the night bus', 'Get on the night bus. This leaves Halvick for good.');
  if (has(s, 'train') && s.place === 'station' && s.t <= TIME.train) add('board_train', 'Get on the night train', 'Get on the night train. This leaves Halvick for good.');
  if (has(s, 'kestrel') && s.place === 'airport') add('board_kestrel', 'Fly Kestrel 88', 'Board Kestrel 88 at 05:20. This leaves Halvick for good.');
  // The old seat is only a way home while she has nothing better from here.
  const better = has(s, 'kestrel') || (has(s, 'bus') && s.t <= TIME.bus);
  if (has(s, 'northbird') && s.place === 'airport' && !better) add('board_northbird', 'Fly Northbird 610', 'Board Northbird 610 at 06:10. This leaves Halvick for good.');
  return m;
}

const nextFerry = (t) => (t <= 600 ? 600 : t <= 660 ? 660 : 720);

/** The next ride to try from Port Ellery to her door: the fastest one that has not turned her card down. */
function lastRide(s) {
  const airport = s.place === 'landed';
  const ferry = nextFerry(s.t);
  const rides = [
    { by: 'taxi', cost: COST.taxiHome, home: s.t + (airport ? 30 : 40), label: 'Taxi home, $70', text: 'The taxi took Maya to her door.' },
    airport
      ? { by: 'shuttle', cost: COST.shuttle, home: s.t <= 650 ? 680 : 740, label: 'Shuttle bus, $10', text: 'The shuttle bus stopped in every village on the way.' }
      : { by: 'ferry', cost: COST.ferry, home: ferry + 30, label: `Ferry at ${clock(ferry)}, $15`, text: `The ${clock(ferry)} ferry took Maya to the island.` },
    { by: 'walk', cost: 0, home: s.t + 180, label: 'Walk home', text: 'Maya walked home along the coast road.' },
  ];
  return rides.filter((r) => !s.declined.includes(r.by)).sort((a, b) => a.home - b.home || a.cost - b.cost)[0];
}

/** Let `dt` minutes pass: the last seat may sell, a hold may run out, the line may cancel the train. */
function pass(s, dt) {
  const end = s.t + dt;
  let branches = [{ p: 1, s: { ...s, t: end }, news: [] }];

  if (s.kestrelSeat && !has(s, 'kestrel')) {
    const exposed = s.hold === null ? dt : Math.max(0, end - s.hold);
    const expired = s.hold !== null && end >= s.hold;
    const sold = 1 - (1 - SELLS_PER_MINUTE) ** exposed;
    branches = branches.flatMap((b) => {
      const kept = { p: b.p * (1 - sold), s: { ...b.s, hold: expired ? null : b.s.hold }, news: expired ? [...b.news, 'The hold on the Kestrel 88 seat has run out.'] : b.news };
      if (sold === 0) return [kept];
      const gone = { p: b.p * sold, s: { ...b.s, hold: null, kestrelSeat: false }, news: s.knowsAir ? [...b.news, 'Kestrel 88 has just sold out.'] : b.news };
      return [kept, gone];
    });
  }
  if (s.train === 'unknown' && end >= TIME.trainNews) {
    branches = branches.flatMap((b) => {
      const paidBack = has(b.s, 'train');
      return [
        { p: b.p * TRAIN_RUNS, s: { ...b.s, train: 'running' }, news: s.knowsGround ? [...b.news, 'The line has decided: the night train is running.'] : b.news },
        {
          p: b.p * (1 - TRAIN_RUNS),
          s: { ...b.s, train: 'cancelled', cash: b.s.cash + (paidBack ? COST.train : 0), tickets: b.s.tickets.filter((x) => x !== 'train') },
          news: s.knowsGround ? [...b.news, `The line has decided: the night train is cancelled.${paidBack ? ' The $120 is back on the card.' : ''}`] : b.news,
        },
      ];
    });
  }
  return branches;
}

export function statusLine(s) {
  if (s.homeAt !== null) return `Maya is home at ${clock(s.homeAt)}.`;
  const tickets = s.tickets.length ? s.tickets.map((x) => TICKETS[x]).join(', ') : 'none';
  const hold = s.hold !== null ? ` Hold: Kestrel 88 until ${clock(s.hold)}.` : '';
  return `Now ${clock(s.t)} at ${PLACES[s.place]}. Card: $${s.cash}. Tickets: ${tickets}.${hold}`;
}

/** Every possible result of a move: [{ p, state, text }]. The probabilities add up to 1. */
export function outcomes(state, moveId) {
  if (!legalMoves(state).some((m) => m.id === moveId)) throw new Error(`"${moveId}" is not possible now`);
  const s = { ...state, tickets: [...state.tickets], moves: state.moves + 1 };

  const results = [];
  const finish = (p, next, text, news = []) => {
    const stuck = next.homeAt === null && legalMoves({ ...next, over: false }).length === 0;
    const st = { ...next, over: next.homeAt !== null || next.moves >= MAX_MOVES || stuck };
    const lines = [text, ...news, statusLine(st)];
    if (st.over && st.homeAt === null) lines.push('The night is over and Maya is not on her way.');
    results.push({ p, state: st, text: lines.join(' ') });
  };
  const spend = (dt, next, text) => pass(next, dt).forEach((b) => finish(b.p, b.s, text, b.news));
  const pay = (cost, dt, next, text) => spend(dt, { ...next, cash: s.cash - cost }, text);
  const arrive = (list) => list.forEach(([p, place, t, text]) => finish(p, { ...s, place, t, tickets: [], hold: null }, text));

  switch (moveId) {
    case 'search_flights':
      for (const b of pass(s, 5)) {
        finish(b.p, { ...b.s, knowsAir: true }, b.s.kestrelSeat
          ? 'One other flight has a seat. Kestrel 88: $210, one seat left, leaves 05:20, lands 06:15 at Port Ellery airport. It is almost never late.'
          : 'No other flight has a seat. Kestrel 88 at 05:20 sold out minutes ago.', b.news);
      }
      break;
    case 'search_ground':
      for (const b of pass(s, 5)) {
        finish(b.p, { ...b.s, knowsGround: true }, [
          'Night bus: $55, leaves this airport at 22:20, reaches Port Ellery harbour at 06:50 on a good night, but is late about half the time.',
          'Night train: $120, leaves Halvick station at 23:15, reaches the harbour at 06:20.',
          b.s.train === 'cancelled' ? 'It is cancelled tonight.' : b.s.train === 'running' ? 'It is running tonight.' : 'The storm cancels it 3 times in 10, decided at 22:30.',
          'The station is a $30 taxi away, 25 minutes.',
        ].join(' '), b.news);
      }
      break;
    case 'hold_seat': spend(2, { ...s, hold: s.t + 32 }, `The Kestrel 88 seat is held for Maya until ${clock(s.t + 32)}.`); break;
    case 'buy_flight': pay(COST.kestrel, 5, { ...s, tickets: [...s.tickets, 'kestrel'], hold: null }, 'Kestrel 88 is booked. $210 charged.'); break;
    case 'refund_ticket': spend(5, { ...s, cash: s.cash + COST.refund, tickets: s.tickets.filter((x) => x !== 'northbird') }, 'The Northbird 610 seat is handed back. $80 is on the card.'); break;
    case 'book_hotel': pay(COST.hotel, 10, { ...s, hotel: true }, 'Room 214 is booked for Maya. $65 charged. Breakfast is included.'); break;
    case 'buy_bus_ticket': pay(COST.bus, 5, { ...s, tickets: [...s.tickets, 'bus'] }, 'The night bus is booked. $55 charged.'); break;
    case 'buy_train_ticket': pay(COST.train, 5, { ...s, tickets: [...s.tickets, 'train'] }, 'The night train is booked. $120 charged.'); break;
    case 'taxi_to_station': pay(COST.taxiAcrossTown, 25, { ...s, place: 'station' }, 'Maya is at Halvick station. $30 charged.'); break;
    case 'taxi_to_airport': pay(COST.taxiAcrossTown, 25, { ...s, place: 'airport' }, 'Maya is back at Halvick airport. $30 charged.'); break;
    case 'wait_for_news': spend(TIME.trainNews - s.t, s, 'Maya waits by the departures board.'); break;

    case 'board_bus':
      arrive([
        [0.5, 'harbour', 590, 'The bus made good time and pulled in at the harbour at 06:50.'],
        [0.3, 'harbour', 610, 'The bus was slow over the pass and pulled in at the harbour at 07:10.'],
        [0.2, 'harbour', 640, 'The bus sat behind a fallen tree and pulled in at the harbour at 07:40.'],
      ]);
      break;
    case 'board_train': {
      const run = s.train === 'running' ? 1 : TRAIN_RUNS;
      arrive([
        [run * 0.9, 'harbour', 560, 'The train ran on time and reached the harbour at 06:20.'],
        [run * 0.1, 'harbour', 630, 'The train crawled behind a snowplough and reached the harbour at 07:30.'],
      ]);
      if (run < 1) finish(1 - run, { ...s, t: Math.max(s.t, TIME.trainNews), train: 'cancelled', cash: s.cash + COST.train, tickets: s.tickets.filter((x) => x !== 'train') }, 'The night train is cancelled. The $120 is back on the card.');
      break;
    }
    case 'board_kestrel':
      arrive([
        [0.95, 'landed', 555, 'Kestrel 88 landed at Port Ellery airport at 06:15, on time.'],
        [0.05, 'landed', 645, 'Kestrel 88 was held for de-icing and landed at Port Ellery airport at 07:45.'],
      ]);
      break;
    case 'board_northbird':
      arrive([
        [0.25, 'landed', 605, 'Northbird 610 landed at Port Ellery airport at 07:05, on time.'],
        [0.75, 'landed', 650, 'Northbird 610 waited for its crew and landed at Port Ellery airport at 07:50.'],
      ]);
      break;

    case 'taxi_home': case 'shuttle_home': case 'ferry_home': case 'walk_home': {
      const ride = lastRide(s);
      if (ride.cost > s.cash) finish(1, { ...s, t: s.t + 2, declined: [...s.declined, ride.by] }, `Card declined: the ${ride.by} is $${ride.cost} and the card has $${s.cash}.`);
      else finish(1, { ...s, t: ride.home, cash: s.cash - ride.cost, place: 'home', homeAt: ride.home }, ride.text);
      break;
    }
    default: throw new Error(`No rule for "${moveId}"`);
  }
  return results;
}

/** Play one move: pick an outcome with `random()`, a function that returns 0..1. */
export function play(state, moveId, random) {
  const list = outcomes(state, moveId);
  let x = random();
  for (const o of list) { x -= o.p; if (x < 0) return o; }
  return list[list.length - 1];
}

/** Small seeded random generator, so a recorded run can be repeated exactly. */
export function seeded(seed) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
