const test = require('node:test');
const assert = require('node:assert/strict');
const { createDeck, shuffleDeck, dealCards } = require('../deck');
const {
  createGameState,
  createPlayer,
  startNewHand,
  applyAction,
  advanceRunoutStep,
  STAGES,
} = require('../gameEngine');

test('createDeck produces 52 unique standard pokersolver cards', () => {
  const deck = createDeck();
  assert.equal(deck.length, 52);
  const unique = new Set(deck);
  assert.equal(unique.size, 52);
  assert.ok(unique.has('As'));
  assert.ok(unique.has('Th'));
  assert.ok(unique.has('2c'));
});

test('shuffleDeck preserves all 52 cards and mutates neither original nor loses cards', () => {
  const deck = createDeck();
  const shuffled = shuffleDeck(deck);
  assert.equal(shuffled.length, 52);
  assert.equal(new Set(shuffled).size, 52);
  // Original order untouched
  assert.equal(deck[0], '2s');
});

test('dealCards removes exact number of cards and throws when deck is insufficient', () => {
  const deck = createDeck();
  const hand = dealCards(deck, 5);
  assert.equal(hand.length, 5);
  assert.equal(deck.length, 47);
  assert.throws(() => dealCards(deck, 48));
});

test('startNewHand deals 2 unique hole cards to each player and posts blinds properly (3 players)', () => {
  const state = createGameState();
  state.seats[0] = createPlayer({ id: 'p1', name: 'Alice', seatIndex: 0, chips: 1000 });
  state.seats[1] = createPlayer({ id: 'p2', name: 'Bob', seatIndex: 1, chips: 1000 });
  state.seats[2] = createPlayer({ id: 'p3', name: 'Charlie', seatIndex: 2, chips: 1000 });

  const res = startNewHand(state);
  assert.equal(res.ok, true);
  assert.equal(state.stage, STAGES.PRE_FLOP);
  assert.equal(state.dealerSeatIndex, 0);
  assert.equal(state.smallBlindSeatIndex, 1);
  assert.equal(state.bigBlindSeatIndex, 2);
  assert.equal(state.currentTurnSeatIndex, 0); // UTG acts first pre-flop

  assert.equal(state.seats[1].chips, 990);
  assert.equal(state.seats[2].chips, 980);
  assert.equal(state.pot, 30);

  // Check uniqueness across all dealt hole cards and remaining deck
  const dealt = [
    ...state.seats[0].holeCards,
    ...state.seats[1].holeCards,
    ...state.seats[2].holeCards,
  ];
  assert.equal(dealt.length, 6);
  assert.equal(new Set([...dealt, ...state.deck]).size, 52);
});

test('Heads-Up (2 players) assigns Dealer = Small Blind and Dealer acts first pre-flop, BB acts first post-flop', () => {
  const state = createGameState();
  state.seats[0] = createPlayer({ id: 'p1', name: 'Alice', seatIndex: 0, chips: 1000 });
  state.seats[1] = createPlayer({ id: 'p2', name: 'Bob', seatIndex: 1, chips: 1000 });

  const res = startNewHand(state);
  assert.equal(res.ok, true);
  assert.equal(state.dealerSeatIndex, 0);
  assert.equal(state.smallBlindSeatIndex, 0);
  assert.equal(state.bigBlindSeatIndex, 1);
  assert.equal(state.currentTurnSeatIndex, 0); // Dealer/SB acts first pre-flop

  // Dealer calls BB (10 more), BB checks -> advance to Flop
  assert.equal(applyAction(state, 'p1', 'call').ok, true);
  assert.equal(applyAction(state, 'p2', 'check').ok, true);

  assert.equal(state.stage, STAGES.FLOP);
  assert.equal(state.communityCards.length, 3);
  assert.equal(state.currentTurnSeatIndex, 1); // BB acts first post-flop

  // Check through Flop -> Turn -> River -> Showdown
  assert.equal(applyAction(state, 'p2', 'check').ok, true);
  assert.equal(applyAction(state, 'p1', 'check').ok, true);
  assert.equal(state.stage, STAGES.TURN);
  assert.equal(state.communityCards.length, 4);

  assert.equal(applyAction(state, 'p2', 'check').ok, true);
  assert.equal(applyAction(state, 'p1', 'check').ok, true);
  assert.equal(state.stage, STAGES.RIVER);
  assert.equal(state.communityCards.length, 5);

  assert.equal(applyAction(state, 'p2', 'check').ok, true);
  assert.equal(applyAction(state, 'p1', 'check').ok, true);
  assert.equal(state.stage, STAGES.SHOWDOWN);

  // Total chips strictly conserved
  assert.equal(state.seats[0].chips + state.seats[1].chips, 2000);
});

test('All-in runout deals all remaining streets cleanly and conserves total chips', () => {
  const state = createGameState();
  state.seats[0] = createPlayer({ id: 'p1', name: 'Alice', seatIndex: 0, chips: 500 });
  state.seats[1] = createPlayer({ id: 'p2', name: 'Bob', seatIndex: 1, chips: 1000 });

  startNewHand(state);
  assert.equal(applyAction(state, 'p1', 'allin').ok, true);
  const res = applyAction(state, 'p2', 'call');
  assert.equal(res.ok, true);
  assert.equal(state.awaitingRunout, true);
  assert.equal(state.currentTurnSeatIndex, null);

  let steps = 0;
  while (state.stage !== STAGES.SHOWDOWN && steps < 5) {
    advanceRunoutStep(state);
    steps += 1;
  }

  assert.equal(state.stage, STAGES.SHOWDOWN);
  assert.equal(state.communityCards.length, 5);
  assert.equal(state.seats[0].chips + state.seats[1].chips, 1500);
});
