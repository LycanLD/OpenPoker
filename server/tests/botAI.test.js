const test = require('node:test');
const assert = require('node:assert/strict');
const {
  decideBotAction,
  getBotDelayMs,
  evaluatePostFlopStrength,
  BOT_DELAY_MIN_MS,
  BOT_DELAY_MAX_MS,
  BOT_FAST_DELAY_MS,
} = require('../botAI');
const {
  createGameState,
  createPlayer,
  startNewHand,
  getValidActions,
  applyAction,
  advanceRunoutStep,
  STAGES,
} = require('../gameEngine');

test('getBotDelayMs returns 1200-2500ms with active humans and 500ms when all humans folded', () => {
  assert.equal(getBotDelayMs(false), BOT_FAST_DELAY_MS);
  for (let i = 0; i < 50; i += 1) {
    const delay = getBotDelayMs(true);
    assert.ok(delay >= BOT_DELAY_MIN_MS && delay <= BOT_DELAY_MAX_MS, `delay out of range: ${delay}`);
  }
});

test('evaluatePostFlopStrength classifies Top Pair, Two Pair, Middle Pair, and Weak High Card accurately', () => {
  // Two Pair -> STRONG
  assert.equal(evaluatePostFlopStrength(['As', 'Kd'], ['Ah', 'Kc', '4s']), 'STRONG');
  // Top Pair -> STRONG
  assert.equal(evaluatePostFlopStrength(['As', '9d'], ['Ah', '7c', '2s']), 'STRONG');
  // Overpair -> STRONG
  assert.equal(evaluatePostFlopStrength(['Qs', 'Qd'], ['Jh', '7c', '2s']), 'STRONG');
  // Middle Pair -> MEDIUM
  assert.equal(evaluatePostFlopStrength(['7s', '8d'], ['Ah', '7c', '2s']), 'MEDIUM');
  // Weak High Card without draws -> WEAK
  assert.equal(evaluatePostFlopStrength(['3s', '8d'], ['Ah', 'Kc', '2h', '9s', 'Jd']), 'WEAK');
});

test('Post-flop medium hand calls when bet < 25% pot and folds when bet >= 25% pot', () => {
  // Middle pair (7s on A-7-2 board)
  const smallBetValid = {
    canFold: true,
    canCheck: false,
    canCall: true,
    callAmount: 20,
    toCall: 20,
    canRaise: true,
    minRaiseTo: 40,
    maxRaiseTo: 500,
    canAllIn: true,
    playerBet: 0,
    playerChips: 500,
    currentHighestBet: 20,
    pot: 100, // 20 / 100 = 20% < 25%
  };

  const d1 = decideBotAction({
    holeCards: ['7s', '8d'],
    communityCards: ['Ah', '7c', '2s'],
    stage: 'FLOP',
    pot: 100,
    validActions: smallBetValid,
    rng: () => 0.5,
  });
  assert.equal(d1.action, 'call');

  const bigBetValid = {
    ...smallBetValid,
    callAmount: 40,
    toCall: 40,
    minRaiseTo: 80,
    currentHighestBet: 40,
    pot: 100, // 40 / 100 = 40% >= 25%
  };

  const d2 = decideBotAction({
    holeCards: ['7s', '8d'],
    communityCards: ['Ah', '7c', '2s'],
    stage: 'FLOP',
    pot: 100,
    validActions: bigBetValid,
    rng: () => 0.5,
  });
  assert.equal(d2.action, 'fold');
});

test('Weak post-flop hand bluffs at 10% roll and folds at 50% roll', () => {
  const facingBetValid = {
    canFold: true,
    canCheck: false,
    canCall: true,
    callAmount: 20,
    toCall: 20,
    canRaise: true,
    minRaiseTo: 40,
    maxRaiseTo: 800,
    canAllIn: true,
    playerBet: 0,
    playerChips: 800,
    currentHighestBet: 20,
    pot: 100,
  };

  const bluffDecision = decideBotAction({
    holeCards: ['3s', '8d'],
    communityCards: ['Ah', 'Kc', '2h', '9s', 'Jd'],
    stage: 'RIVER',
    pot: 100,
    validActions: facingBetValid,
    rng: () => 0.05, // < 0.10 -> light bluff
  });
  assert.equal(bluffDecision.action, 'raise');
  assert.ok(bluffDecision.amount >= 40 && bluffDecision.amount <= 800);

  const foldDecision = decideBotAction({
    holeCards: ['3s', '8d'],
    communityCards: ['Ah', 'Kc', '2h', '9s', 'Jd'],
    stage: 'RIVER',
    pot: 100,
    validActions: facingBetValid,
    rng: () => 0.5,
  });
  assert.equal(foldDecision.action, 'fold');
});

test('botAI ALWAYS returns strictly legal actions and never bets more chips than available across 100 full 6-bot hands', () => {
  const state = createGameState();
  for (let i = 0; i < 6; i += 1) {
    state.seats[i] = createPlayer({
      id: `bot_${i}`,
      name: `Bot ${i + 1}`,
      isBot: true,
      seatIndex: i,
      chips: 1000,
    });
  }

  for (let handIdx = 0; handIdx < 100; handIdx += 1) {
    // Rebuy busted bots so we simulate continuous realistic games with varied stacks
    for (const p of state.seats) {
      if (p.chips <= 0) {
        p.chips = 1000;
      }
    }
    const totalChipsBefore = state.seats.reduce((s, p) => s + p.chips, 0);

    const startRes = startNewHand(state);
    assert.equal(startRes.ok, true);

    let safetyGuard = 0;
    while (state.stage !== STAGES.SHOWDOWN && safetyGuard < 200) {
      safetyGuard += 1;

      if (state.awaitingRunout) {
        advanceRunoutStep(state);
        continue;
      }

      const seatIdx = state.currentTurnSeatIndex;
      assert.notEqual(seatIdx, null);
      const bot = state.seats[seatIdx];
      const valid = getValidActions(state, bot.id);
      assert.ok(valid, 'validActions must exist for active bot');

      const decision = decideBotAction({
        holeCards: bot.holeCards,
        communityCards: state.communityCards,
        stage: state.stage,
        pot: state.pot,
        bigBlind: state.bigBlind,
        validActions: valid,
      });

      // Verify bot never bets more than its stack
      if (decision.action === 'raise') {
        assert.ok(decision.amount >= valid.minRaiseTo, 'raise below minRaiseTo');
        assert.ok(decision.amount <= valid.maxRaiseTo, 'raise exceeds maxRaiseTo');
        assert.ok(decision.amount - bot.currentBet <= bot.chips, 'raise exceeds chip stack');
      }

      const applyRes = applyAction(state, bot.id, decision.action, decision.amount);
      assert.equal(
        applyRes.ok,
        true,
        `Bot produced illegal action ${JSON.stringify(decision)} in hand ${handIdx}: ${applyRes.error}`
      );
      assert.ok(bot.chips >= 0, 'Bot chips dropped below zero');
    }

    assert.equal(state.stage, STAGES.SHOWDOWN, 'Hand did not reach SHOWDOWN within step limit');
    const totalChipsAfter = state.seats.reduce((s, p) => s + p.chips, 0);
    assert.equal(totalChipsAfter, totalChipsBefore, 'Total chips not conserved after hand');
  }
});
