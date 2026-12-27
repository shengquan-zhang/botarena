// BotArena logic tests — run: node test.mjs
import { createRequire } from 'node:module';
const require = createRequire(import.meta.url);
const BA = require('./game/engine.js');

let pass = 0, fail = 0;
function check(name, cond) {
  if (cond) { pass++; console.log('ok   ' + name); }
  else { fail++; console.log('FAIL ' + name); }
}

// orders: exactly 30, size 1-5, cap 8-28
const orders = BA.generateOrders('arena-42');
check('30 orders', orders.length === 30);
check('order sizes 1..5', orders.every(o => o.size >= 1 && o.size <= 5));
check('order caps 8..28', orders.every(o => o.cap >= 8 && o.cap <= 28));

// determinism: same seed + bots -> identical log and hash
const a = BA.playDuel('arena-42', 'taktik-v2', 'sprint-v1');
const b = BA.playDuel('arena-42', 'taktik-v2', 'sprint-v1');
check('deterministic log', JSON.stringify(a) === JSON.stringify(b));
check('deterministic hash', a.hash === b.hash && /^[0-9a-f]{8}$/.test(a.hash));
const c = BA.playDuel('arena-43', 'taktik-v2', 'sprint-v1');
check('different seed differs', c.hash !== a.hash);

// structure: two legs, seats swapped, same orders
check('two legs', a.legs.length === 2);
check('seats swapped', a.legs[0].seat0 === 'taktik-v2' && a.legs[1].seat0 === 'sprint-v1');
check('30 rounds per leg', a.legs.every(l => l.rounds.length === 30));

// capacity & scoring invariants across many duels
let invariants = true;
for (const botA of BA.BOTS) for (const botB of BA.BOTS) {
  if (botA.id === botB.id) continue;
  const log = BA.playDuel('stress-' + botA.id + '-' + botB.id, botA.id, botB.id);
  for (const leg of log.legs) {
    const cap = { [botA.id]: 24, [botB.id]: 24 };
    const score = { [botA.id]: 0, [botB.id]: 0 };
    for (const r of leg.rounds) {
      if (r.cost !== 3 * r.size) invariants = false;
      for (const id of [botA.id, botB.id]) {
        const bid = r.bids[id];
        const expectValid = bid !== null && Number.isInteger(bid) && bid > r.cost && bid <= r.cap && cap[id] >= r.size;
        if (r.valid[id] !== expectValid) invariants = false;
      }
      if (r.winner) {
        const loser = r.winner === botA.id ? botB.id : botA.id;
        if (!r.valid[r.winner]) invariants = false;
        if (r.valid[loser] && r.bids[loser] < r.bids[r.winner]) invariants = false; // lowest valid wins
        if (r.profit !== r.bids[r.winner] - r.cost) invariants = false;
        cap[r.winner] -= r.size;
        score[r.winner] += r.profit;
        if (cap[r.winner] < 0) invariants = false;
      } else if (r.profit !== 0) invariants = false;
      if (r.capacityAfter[botA.id] !== cap[botA.id] || r.capacityAfter[botB.id] !== cap[botB.id]) invariants = false;
      if (r.scoreAfter[botA.id] !== score[botA.id] || r.scoreAfter[botB.id] !== score[botB.id]) invariants = false;
    }
    if (leg.scores[botA.id] !== score[botA.id] || leg.scores[botB.id] !== score[botB.id]) invariants = false;
  }
  const tA = log.legs[0].scores[botA.id] + log.legs[1].scores[botA.id];
  const tB = log.legs[0].scores[botB.id] + log.legs[1].scores[botB.id];
  if (log.totals[botA.id] !== tA || log.totals[botB.id] !== tB) invariants = false;
  const expectWinner = tA > tB ? botA.id : tB > tA ? botB.id : null;
  if (log.winner !== expectWinner) invariants = false;
  if (!BA.verifyLog(log).ok) invariants = false;
}
check('capacity/scoring/seat-swap invariants (56 duels)', invariants);

// tie goes to fixed seat priority (seat 1): identical bots, leg1 seat0 wins ties
const tie = BA.playDuel('tie-check', 'sprint-v1', 'sprint-v1');
check('mirror duel is a draw', tie.winner === null && tie.totals['sprint-v1'] >= 0);

// bid validation rules
check('bid == cost invalid', !BA.validateBid(9, { size: 3, cap: 28 }, 24).valid);
check('bid above cap invalid', !BA.validateBid(29, { size: 3, cap: 28 }, 24).valid);
check('bid without capacity invalid', !BA.validateBid(10, { size: 3, cap: 28 }, 2).valid);
check('pass invalid', !BA.validateBid(null, { size: 3, cap: 28 }, 24).valid);
check('normal bid valid', BA.validateBid(10, { size: 3, cap: 28 }, 24).valid);

// tampered log fails verification
const tampered = JSON.parse(JSON.stringify(a));
tampered.totals['taktik-v2'] += 5;
check('tampered log rejected', !BA.verifyLog(tampered).ok);
check('exported log verifies', BA.verifyLog(JSON.parse(JSON.stringify(a))).ok);

// leaderboard: 8 bots, each plays 7, points = 3W + D
const league = BA.leaderboard('league-1');
check('leaderboard has 8 bots', league.rows.length === 8);
check('each bot played 7', league.rows.every(r => r.played === 7));
check('points = 3W + D', league.rows.every(r => r.points === 3 * r.wins + r.draws));
check('W+D+L = played', league.rows.every(r => r.wins + r.draws + r.losses === r.played));
check('leaderboard deterministic', JSON.stringify(BA.leaderboard('league-1').rows) === JSON.stringify(league.rows));

// version comparison: 3 opponents x 3 seeds
const cmp = BA.compareVersions('Taktik', ['11', '42', '777']);
check('compare: 9 matches', cmp.matches.length === 9);
check('compare: 3 opponents', cmp.opponents.length === 3);
check('compare: delta consistent', cmp.summary.scoreDelta === cmp.summary.v2Score - cmp.summary.v1Score);
check('compare: changed orders well-formed', cmp.changedOrders.every(x => x.winnerWithV1 !== x.winnerWithV2));

console.log('\n' + pass + ' passed, ' + fail + ' failed');
console.log('sample duel arena-42 taktik-v2 vs sprint-v1:', a.totals, 'winner', a.winner, 'hash', a.hash);
console.log('league leader:', league.rows[0].label, league.rows[0].points, 'pts');
process.exit(fail ? 1 : 0);
