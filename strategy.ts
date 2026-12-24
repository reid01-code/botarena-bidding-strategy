// Deterministic BotArena bidding strategy.
//
// Duel rules (from the bounty brief):
//   - 30 delivery orders, each needing 1-5 capacity units, price ceiling 8-28.
//   - Each bot starts with 24 capacity units; cost is 3 points per unit.
//   - A valid bid is an integer above cost, not above the ceiling, and the
//     bot must have enough capacity left. Lowest valid bid wins and earns
//     bid - cost; ties go to a fixed seat priority. The same orders are
//     played twice with seats swapped.
//
// How this strategy chooses a bid (pure function, no randomness, no clock):
//   1. Density first. maxMarginPerUnit = ceiling / size - 3 is the most
//      profit one capacity unit could earn on this order. Capacity (24) is
//      far scarcer than demand (30 orders averaging 3 units), so early on
//      the bot only bids when maxMarginPerUnit clears a high bar (~3.9).
//      The bar falls toward ~0.1 as the duel runs out, and drops at once
//      when remaining capacity is plentiful versus the orders left, so
//      capacity is never left idle at the end.
//   2. Price by density. The bid is a fraction of the ceiling,
//      clamp(1.30 - 0.07 * maxMarginPerUnit, 0.42, 1.00). On a jackpot
//      order (small size, high ceiling) it bids a low fraction: still a
//      large profit per unit, and low enough to actually win the order
//      instead of donating it to a cheaper rival. On a marginal order it
//      bids near the ceiling: if a rival wants it, they win it cheaply
//      and burn their own scarce capacity, while this bot keeps its
//      capacity for later orders it can take at full price once the
//      rival is exhausted or passes.
//   3. Endgame urgency. When capacity left is large relative to the
//      orders remaining, the fraction is cut (and capped at 0.70 over the
//      last three orders) so leftover capacity converts into wins rather
//      than expiring unused.
//   4. Safety clamps. The result is always an integer in
//      [cost + 1, ceiling], or a pass (null) when the order cannot be
//      served profitably: size above remaining capacity, or ceiling at
//      or below cost.
//
// The same input always produces the same bid.

export interface BidInput {
  /** Capacity units this order needs (1-5). Alias: s. */
  size?: number;
  s?: number;
  /** Price ceiling in points (8-28). Alias: c. */
  ceiling?: number;
  c?: number;
  /** Own remaining capacity. Alias: cap. */
  capacity?: number;
  cap?: number;
  /** Orders remaining including this one (30 down to 1). Alias: left. */
  ordersLeft?: number;
  left?: number;
  /** 0-based index of this order, used only to derive ordersLeft. */
  orderIndex?: number;
  idx?: number;
}

export const TOTAL_ORDERS = 30;
export const START_CAPACITY = 24;
export const COST_PER_UNIT = 3;

function clamp(value: number, lo: number, hi: number): number {
  return Math.min(hi, Math.max(lo, value));
}

/**
 * Choose a bid for one order.
 * Returns an integer bid, or null to pass.
 */
export function bid(input: BidInput): number | null {
  const size = input.size ?? input.s;
  const ceiling = input.ceiling ?? input.c;
  const capacity = input.capacity ?? input.cap;
  if (size === undefined || ceiling === undefined || capacity === undefined) {
    return null;
  }
  if (!Number.isFinite(size) || !Number.isFinite(ceiling)) return null;
  if (!Number.isFinite(capacity)) return null;

  const cost = COST_PER_UNIT * size;
  // Cannot serve it, or it cannot pay above cost: pass.
  if (size <= 0 || size > capacity) return null;
  if (ceiling <= cost) return null;

  const index = input.orderIndex ?? input.idx;
  const ordersLeft = clamp(
    input.ordersLeft ?? input.left ??
      (index !== undefined ? TOTAL_ORDERS - index : TOTAL_ORDERS),
    1,
    TOTAL_ORDERS,
  );

  // Most profit one capacity unit could earn on this order.
  const maxMarginPerUnit = ceiling / size - COST_PER_UNIT;

  // Capacity pressure: >1 means capacity exceeds expected remaining demand
  // (average order size 3), so idle capacity is the bigger risk.
  const urgency = capacity / (ordersLeft * 3);

  // Selectivity bar: strict early, permissive late, dropped when capacity
  // is plentiful relative to what is left to spend it on.
  let threshold = 3.9 + (0.1 - 3.9) * (1 - ordersLeft / TOTAL_ORDERS);
  if (urgency > 0.8) threshold = Math.min(threshold, 0.2);
  if (maxMarginPerUnit < threshold) return null;

  // Fraction of the ceiling to bid: low on jackpots (win them, still earn
  // a lot per unit), near the ceiling on marginal orders (let a rival
  // burn capacity winning them cheap, or take them at full price).
  let fraction = clamp(1.3 - 0.07 * maxMarginPerUnit, 0.42, 1.0);
  if (urgency > 0.7) {
    fraction -= Math.min(0.1, (urgency - 0.7) * 0.5);
  }
  if (ordersLeft <= 3) fraction = Math.min(fraction, 0.7);

  const result = clamp(Math.floor(fraction * ceiling), cost + 1, ceiling);
  return Number.isInteger(result) ? result : null;
}

export default bid;
