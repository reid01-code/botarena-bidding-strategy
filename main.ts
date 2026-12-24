// Self-test and simulation for the deterministic BotArena strategy.
//
// Runs entirely offline with fixed seeds, so two runs print byte-identical
// output. It checks bid validity over the whole input space, then plays
// seat-swapped duels (30 orders, 24 capacity each, cost 3/unit, lowest
// valid bid wins, seat priority breaks ties) against reference bots in
// the spirit of the brief: Sprint (bids low for volume), Marge (bids for
// margin), Taktik (adapts to capacity and orders left) and Zufall-fix
// (seeded pseudo-random). Order sizes are uniform 1-5 and ceilings
// uniform 8-28, matching the ranges in the brief; the exact generator
// of the arena is not published, so these are plausible stand-ins, and
// extra selective/adversarial variants are included as a robustness check.

import { bid } from "./strategy.ts";

interface Order {
  size: number;
  ceiling: number;
}
interface State extends Order {
  capacity: number;
  ordersLeft: number;
  index: number;
  seat: number;
}
type Bot = (state: State) => number | null;

function fail(message: string): never {
  throw new Error(message);
}

// --- validity sweep: every bid must obey the rules, deterministically ---
for (let size = 1; size <= 5; size++) {
  for (let ceiling = 8; ceiling <= 28; ceiling++) {
    for (let capacity = 0; capacity <= 24; capacity++) {
      for (let ordersLeft = 1; ordersLeft <= 30; ordersLeft++) {
        const input = { size, ceiling, capacity, ordersLeft };
        const first = bid(input);
        const second = bid(input);
        if (first !== second) fail(`non-deterministic bid for ${JSON.stringify(input)}`);
        if (first === null) continue;
        if (!Number.isInteger(first)) fail("bid is not an integer");
        if (first <= 3 * size) fail("bid is not above cost");
        if (first > ceiling) fail("bid is above the ceiling");
        if (size > capacity) fail("bid without enough capacity");
      }
    }
  }
}
console.log("validity sweep: all bids legal and deterministic");

// --- deterministic order generation (mulberry32) ---
function rng(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function genOrders(seed: number): Order[] {
  const rand = rng(seed);
  const orders: Order[] = [];
  for (let i = 0; i < 30; i++) {
    orders.push({
      size: 1 + Math.floor(rand() * 5),
      ceiling: 8 + Math.floor(rand() * 21),
    });
  }
  return orders;
}

// --- reference bots ---
const legal = (b: number | null, s: State): number | null =>
  b !== null && b > 3 * s.size && b <= s.ceiling && s.size <= s.capacity
    ? b
    : null;

const sprint: Bot = (s) => legal(3 * s.size + 1, s);
const marge: Bot = (s) => legal(Math.floor(0.75 * s.ceiling), s);
const margeSelective: Bot = (s) =>
  s.ceiling / s.size - 3 < 2 ? null : legal(Math.floor(0.6 * s.ceiling), s);
const taktik: Bot = (s) => {
  const ratio = s.capacity / Math.max(1, s.ordersLeft);
  const marginPerUnit = 0.5 + 2.5 * Math.max(0, 1 - ratio);
  return legal(
    Math.min(s.ceiling, Math.ceil(3 * s.size + marginPerUnit * s.size)),
    s,
  );
};
const zufallFix: Bot = (s) => {
  if (s.size > s.capacity || s.ceiling <= 3 * s.size) return null;
  const rand = rng(1000 + s.index * 17 + s.seat * 131);
  if (rand() < 0.15) return null;
  return 3 * s.size + 1 + Math.floor(rand() * (s.ceiling - 3 * s.size));
};

const mine: Bot = (s) =>
  bid({
    size: s.size,
    ceiling: s.ceiling,
    capacity: s.capacity,
    ordersLeft: s.ordersLeft,
  });

// --- duel engine: same orders twice, seats swapped ---
function play(orders: Order[], a: Bot, b: Bot, aHasPriority: boolean): [number, number] {
  const caps = [24, 24];
  const scores = [0, 0];
  const bots = [a, b];
  orders.forEach((order, index) => {
    const bids = bots.map((bot, i) => {
      const seat = (i === 0) === aHasPriority ? 0 : 1;
      const state: State = {
        ...order,
        capacity: caps[i],
        ordersLeft: 30 - index,
        index,
        seat,
      };
      return legal(bot(state), state);
    });
    if (bids[0] === null && bids[1] === null) return;
    let winner: number;
    if (bids[1] === null) winner = 0;
    else if (bids[0] === null) winner = 1;
    else if (bids[0] < bids[1]) winner = 0;
    else if (bids[1] < bids[0]) winner = 1;
    else winner = aHasPriority ? 0 : 1;
    caps[winner] -= order.size;
    scores[winner] += (bids[winner] as number) - 3 * order.size;
  });
  return [scores[0], scores[1]];
}

function duel(orders: Order[], opponent: Bot): [number, number] {
  const first = play(orders, mine, opponent, true);
  const second = play(orders, mine, opponent, false);
  return [first[0] + second[0], first[1] + second[1]];
}

const opponents: Record<string, Bot> = {
  Sprint: sprint,
  Marge: marge,
  "Marge-selective": margeSelective,
  Taktik: taktik,
  "Zufall-fix": zufallFix,
};

for (const [name, opponent] of Object.entries(opponents)) {
  for (const duels of [20, 500]) {
    let wins = 0;
    let draws = 0;
    let diff = 0;
    for (let seed = 1; seed <= duels; seed++) {
      const [own, theirs] = duel(genOrders(seed), opponent);
      if (own > theirs) wins++;
      else if (own === theirs) draws++;
      diff += own - theirs;
    }
    console.log(
      `vs ${name}: ${wins}/${duels} duel wins (${((wins / duels) * 100).toFixed(1)}%), ` +
        `${draws} draws, avg score diff ${(diff / duels).toFixed(1)}`,
    );
  }
}
