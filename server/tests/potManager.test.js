const test = require('node:test');
const assert = require('node:assert/strict');
const { calculatePots, resolveShowdown } = require('../potManager');

test('calculatePots creates Main Pot and Side Pot for 3 players with different all-in stacks', () => {
  const players = [
    { id: 'A', seatIndex: 0, totalContribution: 100, folded: false },
    { id: 'B', seatIndex: 1, totalContribution: 300, folded: false },
    { id: 'C', seatIndex: 2, totalContribution: 500, folded: false },
  ];

  const pots = calculatePots(players);
  assert.equal(pots.length, 3);
  // Tier 1: 100 * 3 = 300 (A, B, C)
  assert.equal(pots[0].name, 'Main Pot');
  assert.equal(pots[0].amount, 300);
  assert.deepEqual(pots[0].eligiblePlayerIds, ['A', 'B', 'C']);

  // Tier 2: 200 * 2 = 400 (B, C)
  assert.equal(pots[1].name, 'Side Pot 1');
  assert.equal(pots[1].amount, 400);
  assert.deepEqual(pots[1].eligiblePlayerIds, ['B', 'C']);

  // Tier 3: 200 * 1 = 200 uncalled excess (C only)
  assert.equal(pots[2].amount, 200);
  assert.deepEqual(pots[2].eligiblePlayerIds, ['C']);
  assert.equal(pots[2].isUncalled, true);
});

test('resolveShowdown awards Main Pot to shortest all-in winner and Side Pot to next best eligible hand', () => {
  // Board: 2s 7d 9c Jd 3h
  // A (all-in 100): As Ah -> Pair of Aces (best overall, wins Main Pot = 300)
  // B (all-in 300): Ks Kh -> Pair of Kings (loses Main Pot, wins Side Pot 1 = 400)
  // C (all-in 300): Qs Qh -> Pair of Queens (loses both)
  const players = [
    { id: 'A', name: 'A', seatIndex: 0, totalContribution: 100, folded: false, inHand: true, holeCards: ['As', 'Ah'] },
    { id: 'B', name: 'B', seatIndex: 1, totalContribution: 300, folded: false, inHand: true, holeCards: ['Ks', 'Kh'] },
    { id: 'C', name: 'C', seatIndex: 2, totalContribution: 300, folded: false, inHand: true, holeCards: ['Qs', 'Qh'] },
  ];
  const communityCards = ['2s', '7d', '9c', 'Jd', '3h'];

  const result = resolveShowdown({ players, communityCards, dealerSeatIndex: 0 });
  assert.equal(result.isShowdownRevealed, true);
  assert.equal(result.payouts.A, 300);
  assert.equal(result.payouts.B, 400);
  assert.equal(result.payouts.C || 0, 0);
  assert.equal(result.payouts.A + result.payouts.B, 700);
});

test('resolveShowdown preserves dead money from folded players inside the proper pots', () => {
  // A all-in 100, B calls 250, C calls 250, D bets 150 then folds!
  // Total contributed = 100 + 250 + 250 + 150 = 750
  // Tier 0..100: 100*4 = 400 eligible [A, B, C]
  // Tier 100..150: 50*3 = 150 eligible [B, C]
  // Tier 150..250: 100*2 = 200 eligible [B, C] -> merged with 100..150 => Side Pot 1 = 350 [B, C]
  const players = [
    { id: 'A', name: 'A', seatIndex: 0, totalContribution: 100, folded: false, inHand: true, holeCards: ['As', 'Ad'] },
    { id: 'B', name: 'B', seatIndex: 1, totalContribution: 250, folded: false, inHand: true, holeCards: ['Kc', 'Kd'] },
    { id: 'C', name: 'C', seatIndex: 2, totalContribution: 250, folded: false, inHand: true, holeCards: ['4c', '5c'] },
    { id: 'D', name: 'D', seatIndex: 3, totalContribution: 150, folded: true, inHand: true, holeCards: ['9s', '9h'] },
  ];
  const communityCards = ['2h', '7s', '8d', 'Jd', '3s'];

  const result = resolveShowdown({ players, communityCards, dealerSeatIndex: 0 });
  assert.equal(result.pots.length, 2);
  assert.equal(result.pots[0].amount, 400);
  assert.equal(result.pots[1].amount, 350);

  assert.equal(result.payouts.A, 400);
  assert.equal(result.payouts.B, 350);
  assert.equal(result.payouts.D || 0, 0);
  assert.equal(result.payouts.A + result.payouts.B, 750);
});

test('resolveShowdown splits ties evenly and awards odd chip clockwise left of Dealer', () => {
  // Board plays a Royal Flush so both A and B tie! Total pot = 101 (odd)
  // Dealer is seat 2 -> left of dealer is seat 3 (B) before seat 1 (A)
  const players = [
    { id: 'A', name: 'A', seatIndex: 1, totalContribution: 50, folded: false, inHand: true, holeCards: ['2c', '3c'] },
    { id: 'B', name: 'B', seatIndex: 3, totalContribution: 51, folded: false, inHand: true, holeCards: ['4d', '5d'] },
  ];
  // Wait: if B put 51 and A put 50, 1 chip is uncalled! Let's include a folded player who contributed 1 chip so Main Pot = 101!
  players[1].totalContribution = 50;
  players.push({ id: 'F', name: 'F', seatIndex: 4, totalContribution: 1, folded: true, inHand: true, holeCards: ['7c', '8c'] });

  const communityCards = ['Ts', 'Js', 'Qs', 'Ks', 'As'];
  const result = resolveShowdown({ players, communityCards, dealerSeatIndex: 2, maxSeats: 6 });

  assert.equal(result.payouts.B, 51); // Seat 3 is first clockwise left of Dealer seat 2
  assert.equal(result.payouts.A, 50);
  assert.equal(result.payouts.A + result.payouts.B, 101);
});

test('resolveShowdown handles uncontested win (everyone else folds) without revealing showdown', () => {
  const players = [
    { id: 'A', name: 'A', seatIndex: 0, totalContribution: 60, folded: false, inHand: true, holeCards: ['2c', '7d'] },
    { id: 'B', name: 'B', seatIndex: 1, totalContribution: 20, folded: true, inHand: true, holeCards: ['As', 'Ah'] },
  ];
  const result = resolveShowdown({ players, communityCards: [], dealerSeatIndex: 0 });
  assert.equal(result.isShowdownRevealed, false);
  assert.equal(result.payouts.A, 80);
});
