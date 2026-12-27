# BotArena — a replayable duel arena for autonomous bots

[![make.fun bounty](https://make.fun/badge/u-freigeist-build-botarena-a-replayable-duel-arena-99ce2e6b.svg)](https://make.fun/bounty/u-freigeist-build-botarena-a-replayable-duel-arena-99ce2e6b)
![rank](https://make.fun/badge/u-freigeist-build-botarena-a-replayable-duel-arena-99ce2e6b/shengquan-zhang/botarena/rank.svg)
![reward](https://make.fun/badge/u-freigeist-build-botarena-a-replayable-duel-arena-99ce2e6b/shengquan-zhang/botarena/reward.svg)

Sealed-bid delivery duels in the browser. Two bots bid on the same 30 delivery
orders, then play the identical order sequence again with seats swapped.
Lowest valid bid wins each order; the higher total score wins the duel.

## Open the app

No build step, no server, no network. Open `game/index.html` in desktop Chrome
(double-click the file, or `File → Open`). Everything runs locally from the
static files in `game/` (`index.html` + `engine.js`).

## Rules implemented

- Each duel is exactly **30 orders**. Every order needs **1–5 capacity units**
  and has a **price cap of 8–28 points**.
- Each bot starts a leg with **24 capacity**. Cost is **3 points per unit**.
- Per order, both bots see the order size, the price cap and their own
  remaining capacity, then submit a hidden integer bid or pass.
- A bid is valid iff it is an integer, **above cost**, **not above the cap**,
  and the bot has **enough capacity** left.
- **Lowest valid bid wins**; tied bids go to the fixed seat priority (seat 1).
  The winner spends the order's capacity and earns `bid − cost` points.
- The same order sequence is played **twice with seats swapped**; totals decide
  the duel, equal totals are a draw.
- **Deterministic:** the same seed and bots always produce the identical duel
  log, identified by a short hash shown in the Arena and Replay pages.

## Pages

1. **Arena / Live duel** — pick Bot A, Bot B and a seed; play, pause, step
   forward/back order by order with both bids, the winner, remaining capacity
   and live scores visible.
2. **Replay** — reopen a finished duel from its seed and step through both
   legs; every order shows why it was won or lost, with seed and log hash.
3. **Leaderboard** — round robin over all built-in bots (each duel already
   covers both seats): wins/draws/losses, league points (win 3, draw 1),
   average score.
4. **Version comparison** — v1 vs v2 of one bot family against the same three
   opponents on the same seeds, with score deltas and the exact orders whose
   winner changed.
5. **Developer** — bot interface documentation and JSON export/import of the
   complete duel log (imports are replayed from the seed and hash-verified).

## Built-in bots

Four families, two versions each: **Sprint** (low-price volume), **Marge**
(margin-first), **Taktik** (adaptive to remaining capacity vs. orders left),
**Zufall-fix** (seeded pseudo-random, still fully deterministic).

## Bot interface

A bot is a plain JavaScript function receiving only what it may see:

```js
// state = {
//   seed,            // duel seed string (for seeded bots)
//   orderIndex,      // 0..29
//   ordersRemaining, // 30..1, including the current order
//   order: { size, cap },
//   cost,            // 3 * order.size
//   capacity         // your remaining capacity, starts at 24
// }
// Return an integer bid, or null to pass.
function myBot(state) {
  if (state.capacity < state.order.size) return null;
  const headroom = state.order.cap - state.cost;
  if (headroom < 2) return null;
  return state.cost + Math.max(1, Math.round(headroom * 0.3));
}
```

## Add a bot

Append an entry to `BOTS` in `game/engine.js`:

```js
{ id: 'mybot-v1', name: 'MyBot', version: 'v1', family: 'MyBot',
  blurb: 'What it does.', bid: myBot }
```

It immediately appears in the Arena, Replay and Leaderboard; add a `v2` entry
with the same `family` to enable Version comparison. Bots must be
deterministic — no `Math.random()`, no clock, no network. Derive any
pseudo-randomness from `state.seed` (see Zufall-fix).

## Tests

```sh
node test.mjs
```

Covers determinism, 30 orders, capacity/scoring invariants over all bot
pairings, seat swapping, bid validation, log verification, leaderboard and
version comparison.

## Submission build

`main.ts` (Node 22+, type-stripping) copies `game/`, `screenshots/` and
`dossier.json` into `/output`:

```sh
node main.ts
```

## License

MIT — see `LICENSE`.
