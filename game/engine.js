/*
 * BotArena engine — deterministic sealed-bid delivery duels.
 * Works in the browser (window.BotArena) and in Node (module.exports).
 * No network, no dependencies.
 */
(function (global) {
  'use strict';

  var ORDERS_PER_DUEL = 30;
  var START_CAPACITY = 24;
  var COST_PER_UNIT = 3;

  /* ---------- deterministic RNG (mulberry32) ---------- */
  function hashSeed(str) {
    var h = 2166136261 >>> 0;
    str = String(str);
    for (var i = 0; i < str.length; i++) {
      h ^= str.charCodeAt(i);
      h = Math.imul(h, 16777619);
    }
    return h >>> 0;
  }
  function mulberry32(seedInt) {
    var a = seedInt >>> 0;
    return function () {
      a |= 0; a = (a + 0x6D2B79F5) | 0;
      var t = Math.imul(a ^ (a >>> 15), 1 | a);
      t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }

  /* ---------- orders ---------- */
  function generateOrders(seed) {
    var rng = mulberry32(hashSeed('orders:' + seed));
    var orders = [];
    for (var i = 0; i < ORDERS_PER_DUEL; i++) {
      orders.push({
        index: i,
        size: 1 + Math.floor(rng() * 5),        // 1..5 capacity units
        cap: 8 + Math.floor(rng() * 21)          // 8..28 points
      });
    }
    return orders;
  }

  /* ---------- bots ----------
   * Bot interface: function (state) -> integer bid | null (pass)
   * state = { seed, orderIndex, ordersRemaining, order:{size,cap}, cost, capacity }
   * A bot only sees the order and its own remaining capacity.
   */
  function clampBid(state, bid) {
    if (bid === null || bid === undefined) return null;
    bid = Math.round(bid);
    if (state.capacity < state.order.size) return null;
    if (bid <= state.cost) bid = state.cost + 1;
    if (bid > state.order.cap) return null;
    if (bid <= state.cost) return null;
    return bid;
  }
  // bid at cost + marginFraction of the available headroom (cap - cost)
  function marginBid(state, fraction) {
    var headroom = state.order.cap - state.cost;
    if (headroom < 1) return null;
    return clampBid(state, state.cost + Math.max(1, Math.round(headroom * fraction)));
  }

  var BOTS = [
    {
      id: 'sprint-v1', name: 'Sprint', version: 'v1', family: 'Sprint',
      blurb: 'Low-price volume hunter: bids just above cost to win many orders.',
      bid: function (s) { return marginBid(s, 0.12); }
    },
    {
      id: 'sprint-v2', name: 'Sprint', version: 'v2', family: 'Sprint',
      blurb: 'Sprint, slightly greedier: a bit more margin, still volume-first.',
      bid: function (s) { return marginBid(s, 0.22); }
    },
    {
      id: 'marge-v1', name: 'Marge', version: 'v1', family: 'Marge',
      blurb: 'Margin bot: only bids when the profit per unit is healthy.',
      bid: function (s) {
        var headroom = s.order.cap - s.cost;
        if (headroom < s.order.size * 2) return null; // wants >=2 pts/unit headroom
        return marginBid(s, 0.55);
      }
    },
    {
      id: 'marge-v2', name: 'Marge', version: 'v2', family: 'Marge',
      blurb: 'Marge, pickier: demands more headroom, bids higher when it plays.',
      bid: function (s) {
        var headroom = s.order.cap - s.cost;
        if (headroom < s.order.size * 3) return null;
        return marginBid(s, 0.65);
      }
    },
    {
      id: 'taktik-v1', name: 'Taktik', version: 'v1', family: 'Taktik',
      blurb: 'Adaptive: prices by remaining capacity vs. orders left; spends late, saves early.',
      bid: function (s) {
        var pressure = s.capacity / Math.max(1, s.ordersRemaining); // capacity per remaining order
        var fraction;
        if (pressure > 1.6) fraction = 0.15;       // plenty of capacity: bid low, use it
        else if (pressure > 0.9) fraction = 0.35;
        else if (pressure > 0.45) fraction = 0.55; // scarce: only win at a good price
        else fraction = 0.75;
        if (s.ordersRemaining <= 3 && s.capacity >= s.order.size) fraction = Math.min(fraction, 0.2);
        return marginBid(s, fraction);
      }
    },
    {
      id: 'taktik-v2', name: 'Taktik', version: 'v2', family: 'Taktik',
      blurb: 'Taktik tuned: sharper endgame, passes on thin orders while capacity is scarce.',
      bid: function (s) {
        var headroom = s.order.cap - s.cost;
        var pressure = s.capacity / Math.max(1, s.ordersRemaining);
        if (pressure < 0.6 && headroom < s.order.size * 2 && s.ordersRemaining > 4) return null;
        var fraction;
        if (pressure > 1.8) fraction = 0.1;
        else if (pressure > 1.0) fraction = 0.28;
        else if (pressure > 0.5) fraction = 0.5;
        else fraction = 0.7;
        if (s.ordersRemaining <= 4 && s.capacity >= s.order.size) fraction = Math.min(fraction, 0.15);
        return marginBid(s, fraction);
      }
    },
    {
      id: 'zufall-v1', name: 'Zufall-fix', version: 'v1', family: 'Zufall-fix',
      blurb: 'Seeded pseudo-random: deterministic coin flips from the duel seed.',
      bid: function (s) {
        var rng = mulberry32(hashSeed('zufall-v1:' + s.seed + ':' + s.orderIndex + ':' + s.capacity));
        if (rng() < 0.18) return null;
        return marginBid(s, 0.1 + rng() * 0.7);
      }
    },
    {
      id: 'zufall-v2', name: 'Zufall-fix', version: 'v2', family: 'Zufall-fix',
      blurb: 'Zufall-fix reseeded: fewer passes, wider price spread.',
      bid: function (s) {
        var rng = mulberry32(hashSeed('zufall-v2:' + s.seed + ':' + s.orderIndex + ':' + s.capacity));
        if (rng() < 0.08) return null;
        return marginBid(s, 0.05 + rng() * 0.85);
      }
    }
  ];

  function botById(id) {
    for (var i = 0; i < BOTS.length; i++) if (BOTS[i].id === id) return BOTS[i];
    return null;
  }
  function botLabel(bot) { return bot.name + ' ' + bot.version; }

  /* ---------- one leg: seat0 vs seat1 over the order sequence ---------- */
  function validateBid(bid, order, capacity) {
    var cost = COST_PER_UNIT * order.size;
    if (bid === null || bid === undefined) return { valid: false, reason: 'pass' };
    if (!Number.isInteger(bid)) return { valid: false, reason: 'not an integer bid' };
    if (capacity < order.size) return { valid: false, reason: 'not enough capacity' };
    if (bid <= cost) return { valid: false, reason: 'bid not above cost (' + cost + ')' };
    if (bid > order.cap) return { valid: false, reason: 'bid above price cap (' + order.cap + ')' };
    return { valid: true, reason: 'valid' };
  }

  function playLeg(seed, orders, seat0, seat1) {
    var capacity = {}; capacity[seat0.id] = START_CAPACITY; capacity[seat1.id] = START_CAPACITY;
    var score = {}; score[seat0.id] = 0; score[seat1.id] = 0;
    var rounds = [];
    orders.forEach(function (order, i) {
      var cost = COST_PER_UNIT * order.size;
      function ask(bot) {
        return bot.bid({
          seed: seed, orderIndex: i, ordersRemaining: ORDERS_PER_DUEL - i,
          order: { size: order.size, cap: order.cap }, cost: cost,
          capacity: capacity[bot.id]
        });
      }
      var bid0 = ask(seat0), bid1 = ask(seat1);
      var v0 = validateBid(bid0, order, capacity[seat0.id]);
      var v1 = validateBid(bid1, order, capacity[seat1.id]);
      var winner = null, reason;
      if (v0.valid && v1.valid) {
        if (bid0 < bid1) { winner = seat0; reason = 'lowest valid bid (' + bid0 + ' < ' + bid1 + ')'; }
        else if (bid1 < bid0) { winner = seat1; reason = 'lowest valid bid (' + bid1 + ' < ' + bid0 + ')'; }
        else { winner = seat0; reason = 'tied bids (' + bid0 + ') — fixed seat priority: seat 1 (' + botLabel(seat0) + ') wins'; }
      } else if (v0.valid) {
        winner = seat0; reason = 'only valid bid (' + botLabel(seat1) + ': ' + v1.reason + ')';
      } else if (v1.valid) {
        winner = seat1; reason = 'only valid bid (' + botLabel(seat0) + ': ' + v0.reason + ')';
      } else {
        reason = 'no valid bid (' + botLabel(seat0) + ': ' + v0.reason + '; ' + botLabel(seat1) + ': ' + v1.reason + ')';
      }
      var profit = 0;
      if (winner) {
        var winBid = winner === seat0 ? bid0 : bid1;
        profit = winBid - cost;
        capacity[winner.id] -= order.size;
        score[winner.id] += profit;
      }
      var bids = {}, valid = {}, capAfter = {}, scoreAfter = {};
      bids[seat0.id] = (bid0 === undefined ? null : bid0); bids[seat1.id] = (bid1 === undefined ? null : bid1);
      valid[seat0.id] = v0.valid; valid[seat1.id] = v1.valid;
      capAfter[seat0.id] = capacity[seat0.id]; capAfter[seat1.id] = capacity[seat1.id];
      scoreAfter[seat0.id] = score[seat0.id]; scoreAfter[seat1.id] = score[seat1.id];
      rounds.push({
        index: i, size: order.size, cap: order.cap, cost: cost,
        bids: bids, valid: valid,
        winner: winner ? winner.id : null, profit: profit, reason: reason,
        capacityAfter: capAfter, scoreAfter: scoreAfter
      });
    });
    return { seat0: seat0.id, seat1: seat1.id, rounds: rounds, scores: score, capacityLeft: capacity };
  }

  /* ---------- full duel: same orders, seats swapped, totals decide ---------- */
  function shortHash(text) {
    var h1 = 0xdeadbeef, h2 = 0x41c6ce57;
    for (var i = 0; i < text.length; i++) {
      var ch = text.charCodeAt(i);
      h1 = Math.imul(h1 ^ ch, 2654435761);
      h2 = Math.imul(h2 ^ ch, 1597334677);
    }
    h1 = Math.imul(h1 ^ (h1 >>> 16), 2246822507) ^ Math.imul(h2 ^ (h2 >>> 13), 3266489909);
    h2 = Math.imul(h2 ^ (h2 >>> 16), 2246822507) ^ Math.imul(h1 ^ (h1 >>> 13), 3266489909);
    return ('0000000' + (h2 >>> 0).toString(16)).slice(-8);
  }

  function playDuel(seed, botAId, botBId) {
    var botA = botById(botAId), botB = botById(botBId);
    if (!botA || !botB) throw new Error('unknown bot id');
    seed = String(seed);
    var orders = generateOrders(seed);
    var leg1 = playLeg(seed, orders, botA, botB);   // A in seat 1
    var leg2 = playLeg(seed, orders, botB, botA);   // seats swapped, same orders
    var totals = {};
    totals[botA.id] = leg1.scores[botA.id] + leg2.scores[botA.id];
    totals[botB.id] = leg1.scores[botB.id] + leg2.scores[botB.id];
    var winner = totals[botA.id] > totals[botB.id] ? botA.id
      : totals[botB.id] > totals[botA.id] ? botB.id : null; // null = draw
    var log = {
      app: 'BotArena', logVersion: 1, seed: seed,
      botA: botA.id, botB: botB.id,
      ordersPerDuel: ORDERS_PER_DUEL, startCapacity: START_CAPACITY, costPerUnit: COST_PER_UNIT,
      orders: orders, legs: [leg1, leg2], totals: totals,
      winner: winner, result: winner ? 'win' : 'draw'
    };
    log.hash = shortHash(JSON.stringify(log));
    return log;
  }

  function verifyLog(log) {
    if (!log || log.app !== 'BotArena' || !log.seed || !log.botA || !log.botB) {
      return { ok: false, error: 'not a BotArena duel log' };
    }
    var replayed;
    try { replayed = playDuel(log.seed, log.botA, log.botB); }
    catch (e) { return { ok: false, error: String(e && e.message || e) }; }
    // Compare the whole log, not just the hash field, so edited scores are caught.
    var ok = replayed.hash === log.hash && JSON.stringify(replayed) === JSON.stringify(log);
    return {
      ok: ok,
      expectedHash: replayed.hash, actualHash: log.hash || null,
      error: ok ? null : 'hash mismatch — log does not match a replay from its seed'
    };
  }

  /* ---------- leaderboard: round robin, every pair, both seats (in the duel) ---------- */
  function leaderboard(seed) {
    seed = String(seed === undefined ? 'league-1' : seed);
    var table = {};
    BOTS.forEach(function (b) {
      table[b.id] = { bot: b.id, label: botLabel(b), played: 0, wins: 0, draws: 0, losses: 0, points: 0, scoreFor: 0, scoreAgainst: 0 };
    });
    var duels = [];
    for (var i = 0; i < BOTS.length; i++) {
      for (var j = i + 1; j < BOTS.length; j++) {
        var a = BOTS[i], b = BOTS[j];
        var log = playDuel(seed + ':' + a.id + ':vs:' + b.id, a.id, b.id);
        duels.push(log);
        [a, b].forEach(function (x) {
          var other = x === a ? b : a;
          table[x.id].played++;
          table[x.id].scoreFor += log.totals[x.id];
          table[x.id].scoreAgainst += log.totals[other.id];
        });
        if (log.winner === null) {
          table[a.id].draws++; table[b.id].draws++;
          table[a.id].points += 1; table[b.id].points += 1;
        } else {
          var loser = log.winner === a.id ? b : a;
          table[log.winner].wins++; table[log.winner].points += 3;
          table[loser.id].losses++;
        }
      }
    }
    var rows = Object.keys(table).map(function (id) {
      var r = table[id];
      r.avgScore = r.played ? Math.round((r.scoreFor / r.played) * 100) / 100 : 0;
      r.scoreDiff = r.scoreFor - r.scoreAgainst;
      return r;
    }).sort(function (x, y) {
      return y.points - x.points || y.scoreDiff - x.scoreDiff || y.avgScore - x.avgScore || x.label.localeCompare(y.label);
    });
    return { seed: seed, rows: rows, duels: duels };
  }

  /* ---------- version comparison ---------- */
  function compareVersions(family, seeds) {
    seeds = (seeds && seeds.length ? seeds : ['11', '42', '777']).map(String);
    var v1 = null, v2 = null, opponents = [];
    BOTS.forEach(function (b) {
      if (b.family === family && b.version === 'v1') v1 = b;
      else if (b.family === family && b.version === 'v2') v2 = b;
      else if (b.version === 'v1') opponents.push(b);
    });
    if (!v1 || !v2) throw new Error('unknown bot family: ' + family);
    opponents = opponents.slice(0, 3);
    var matches = [], changedOrders = [];
    var summary = { v1Wins: 0, v2Wins: 0, draws: 0, v1Score: 0, v2Score: 0 };
    opponents.forEach(function (opp) {
      seeds.forEach(function (seed) {
        var duelSeed = 'compare:' + seed;
        var logV1 = playDuel(duelSeed, v1.id, opp.id);
        var logV2 = playDuel(duelSeed, v2.id, opp.id);
        var m = {
          opponent: opp.id, opponentLabel: botLabel(opp), seed: duelSeed,
          v1Score: logV1.totals[v1.id], oppScoreVsV1: logV1.totals[opp.id],
          v2Score: logV2.totals[v2.id], oppScoreVsV2: logV2.totals[opp.id],
          scoreDelta: logV2.totals[v2.id] - logV1.totals[v1.id],
          v1Result: logV1.winner === v1.id ? 'win' : logV1.winner === null ? 'draw' : 'loss',
          v2Result: logV2.winner === v2.id ? 'win' : logV2.winner === null ? 'draw' : 'loss'
        };
        m.resultChanged = m.v1Result !== m.v2Result;
        matches.push(m);
        summary.v1Score += m.v1Score; summary.v2Score += m.v2Score;
        if (m.v1Result === 'win') summary.v1Wins++;
        if (m.v2Result === 'win') summary.v2Wins++;
        // orders whose winner changed between versions (normalised: 'self' / 'opponent' / 'none')
        [0, 1].forEach(function (legIdx) {
          logV1.legs[legIdx].rounds.forEach(function (r1, idx) {
            var r2 = logV2.legs[legIdx].rounds[idx];
            var w1 = r1.winner === v1.id ? 'self' : r1.winner === opp.id ? 'opponent' : 'none';
            var w2 = r2.winner === v2.id ? 'self' : r2.winner === opp.id ? 'opponent' : 'none';
            if (w1 !== w2) {
              changedOrders.push({
                opponent: opp.id, opponentLabel: botLabel(opp), seed: duelSeed,
                leg: legIdx + 1, orderIndex: idx, size: r1.size, cap: r1.cap,
                v1Bid: r1.bids[v1.id], v2Bid: r2.bids[v2.id], opponentBid: r1.bids[opp.id],
                winnerWithV1: w1, winnerWithV2: w2
              });
            }
          });
        });
      });
    });
    summary.scoreDelta = summary.v2Score - summary.v1Score;
    return {
      family: family, v1: v1.id, v2: v2.id,
      v1Label: botLabel(v1), v2Label: botLabel(v2),
      opponents: opponents.map(function (o) { return o.id; }),
      seeds: seeds, matches: matches, changedOrders: changedOrders, summary: summary
    };
  }

  var api = {
    ORDERS_PER_DUEL: ORDERS_PER_DUEL, START_CAPACITY: START_CAPACITY, COST_PER_UNIT: COST_PER_UNIT,
    BOTS: BOTS, botById: botById, botLabel: botLabel,
    generateOrders: generateOrders, validateBid: validateBid,
    playDuel: playDuel, verifyLog: verifyLog, shortHash: shortHash,
    leaderboard: leaderboard, compareVersions: compareVersions
  };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  global.BotArena = api;
})(typeof window !== 'undefined' ? window : globalThis);
