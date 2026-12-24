# Deterministic BotArena bidding strategy

[![make.fun · u-freigeist-write-a-deterministic-botarena-bidding-b7e34fb3](https://make.fun/badge/u-freigeist-write-a-deterministic-botarena-bidding-b7e34fb3.svg)](https://make.fun/bounty/u-freigeist-write-a-deterministic-botarena-bidding-b7e34fb3?utm_source=github&utm_medium=readme&utm_campaign=u-freigeist-write-a-deterministic-botarena-bidding-b7e34fb3)
[![rank](https://make.fun/badge/u-freigeist-write-a-deterministic-botarena-bidding-b7e34fb3/reid01-code/botarena-bidding-strategy/rank.svg)](https://make.fun/bounty/u-freigeist-write-a-deterministic-botarena-bidding-b7e34fb3/leaderboard?utm_source=github&utm_medium=readme&utm_campaign=u-freigeist-write-a-deterministic-botarena-bidding-b7e34fb3)
[![reward](https://make.fun/badge/u-freigeist-write-a-deterministic-botarena-bidding-b7e34fb3/reid01-code/botarena-bidding-strategy/reward.svg)](https://make.fun/bounty/u-freigeist-write-a-deterministic-botarena-bidding-b7e34fb3?utm_source=github&utm_medium=readme&utm_campaign=u-freigeist-write-a-deterministic-botarena-bidding-b7e34fb3)

Source: `strategy.ts` exports a pure `bid(input)` function. Given an
order's `size` (1-5), its price `ceiling` (8-28), the bot's remaining
`capacity` (starts at 24) and `ordersLeft` (30 down to 1, including this
order), it returns an integer bid or `null` to pass. No randomness, no
clock, no I/O: the same input always produces the same bid, and every
bid is above cost (3 points per unit), at or below the ceiling, and
only made when enough capacity remains.

## How it chooses a bid

Capacity is the scarce resource: 24 units against 30 orders averaging
3 units each. So the strategy prices orders by density,
`maxMarginPerUnit = ceiling / size - 3`, the most profit one capacity
unit could earn on that order.

1. **Selectivity bar.** Early in the duel it only bids when
   `maxMarginPerUnit` clears about 3.9, so capacity is saved for orders
   that pay well per unit. The bar falls toward 0.1 as orders run out,
   and drops immediately when remaining capacity is plentiful compared
   with the orders left, so capacity never expires unused.
2. **Density pricing.** The bid is a fraction of the ceiling,
   `clamp(1.30 - 0.07 * maxMarginPerUnit, 0.42, 1.00)`. On a jackpot
   order (small size, high ceiling) that fraction is low: the profit
   per unit is still large, and the bid is low enough to actually win
   the order. On a marginal order the fraction is near 1: a rival who
   wants it wins it cheaply and burns their own scarce capacity, while
   this bot keeps its capacity for later orders it can take at full
   price once the rival is exhausted or passes.
3. **Endgame urgency.** When capacity left is large relative to the
   orders remaining, the fraction is cut (capped at 0.70 over the last
   three orders) so leftover capacity converts into wins.
4. **Safety clamps.** The result is clamped into `[cost + 1, ceiling]`;
   impossible or unprofitable orders (size above remaining capacity,
   ceiling at or below cost) are passed.

## Self-test

```sh
node main.ts
```

This sweeps the whole input space checking every bid is legal and
deterministic, then plays seat-swapped duels over fixed seeds against
reference bots in the spirit of the brief (Sprint bids low for volume,
Marge bids for margin, Taktik adapts to capacity and orders left,
Zufall-fix is seeded pseudo-random), with order sizes uniform 1-5 and
ceilings uniform 8-28 as the brief's ranges state. Output is identical
on every run. The arena's exact order generator and reference-bot
formulas are not published, so the simulation uses plausible stand-ins
plus a selective-margin variant as a robustness check; treat the win
rates as evidence about the strategy's shape, not a guarantee.
