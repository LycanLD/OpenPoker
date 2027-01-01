const { Hand } = require('pokersolver');
const { parseCard } = require('./deck');

const BOT_DELAY_MIN_MS = 1200;
const BOT_DELAY_MAX_MS = 2500;
const BOT_FAST_DELAY_MS = 500;

/**
 * Natural thinking delay for Bot AI.
 * If all human players have folded, shorten delay to 500ms so the hand wraps up quickly.
 */
function getBotDelayMs(hasActiveHuman, rng = Math.random) {
  if (!hasActiveHuman) {
    return BOT_FAST_DELAY_MS;
  }
  return Math.floor(BOT_DELAY_MIN_MS + rng() * (BOT_DELAY_MAX_MS - BOT_DELAY_MIN_MS));
}

/**
 * Evaluates pre-flop 2-card hand strength into 4 tiers:
 * 3 = Premium, 2 = Strong, 1 = Playable, 0 = Weak
 */
function evaluatePreFlopTier(holeCards) {
  if (!Array.isArray(holeCards) || holeCards.length < 2) {
    return 0;
  }

  const c1 = parseCard(holeCards[0]);
  const c2 = parseCard(holeCards[1]);
  const high = Math.max(c1.value, c2.value);
  const low = Math.min(c1.value, c2.value);
  const isPair = high === low;
  const isSuited = c1.suit === c2.suit;
  const gap = high - low;

  // Pocket pairs
  if (isPair) {
    if (high >= 10) return 3; // TT - AA
    if (high >= 7) return 2; // 77 - 99
    return 1; // 22 - 66
  }

  // Premium unpaired
  if (high === 14 && low >= 13) return 3; // AKs, AKo
  if (high === 14 && low === 12 && isSuited) return 3; // AQs

  // Strong unpaired
  if (high === 14 && low >= 11) return 2; // AQo, AJs, AJo
  if (high === 14 && low === 10 && isSuited) return 2; // ATs
  if (high === 13 && low >= 11 && isSuited) return 2; // KQs, KJs
  if (high === 13 && low === 12) return 2; // KQo
  if (high === 12 && low === 11 && isSuited) return 2; // QJs

  // Playable: suited aces, suited connectors, broadway cards
  if (isSuited && high === 14) return 1; // A9s - A2s
  if (isSuited && gap === 1 && low >= 5) return 1; // 65s - JTs
  if (isSuited && gap === 2 && low >= 7) return 1; // 97s - QTs
  if (high >= 11 && low >= 10) return 1; // KJo, QJo, JTo, ATo
  if (high === 13 && low === 10 && isSuited) return 1; // KTs

  return 0;
}

/**
 * Checks if player has a flush draw or open-ended straight draw on Flop/Turn.
 */
function hasGoodDraw(holeCards, communityCards) {
  if (!communityCards || communityCards.length < 3 || communityCards.length >= 5) {
    return false;
  }

  const all = [...holeCards, ...communityCards].map(parseCard);

  // Flush draw: 4 cards of the same suit (at least 1 from hole cards)
  const suitCounts = {};
  for (const c of all) {
    suitCounts[c.suit] = (suitCounts[c.suit] || 0) + 1;
  }
  const holeSuits = new Set(holeCards.map((c) => parseCard(c).suit));
  for (const [suit, count] of Object.entries(suitCounts)) {
    if (count >= 4 && holeSuits.has(suit)) {
      return true;
    }
  }

  // Open-ended straight draw: 4 consecutive distinct ranks
  const uniqueVals = [...new Set(all.map((c) => c.value))].sort((a, b) => a - b);
  if (uniqueVals.includes(14)) {
    uniqueVals.unshift(1);
  }
  for (let i = 0; i <= uniqueVals.length - 4; i += 1) {
    if (uniqueVals[i + 3] - uniqueVals[i] === 3) {
      return true;
    }
  }

  return false;
}

/**
 * Evaluates post-flop hand strength using pokersolver.
 * Returns: 'MONSTER' | 'STRONG' | 'MEDIUM' | 'WEAK'
 */
function evaluatePostFlopStrength(holeCards, communityCards) {
  if (!Array.isArray(holeCards) || holeCards.length < 2 || !Array.isArray(communityCards) || communityCards.length < 3) {
    return 'WEAK';
  }

  const solved = Hand.solve([...holeCards, ...communityCards]);
  const rank = solved.rank; // 1=High Card, 2=Pair, 3=Two Pair, 4=Trips, 5=Straight, 6=Flush, 7=Full House...

  if (rank >= 4) {
    return 'MONSTER';
  }
  if (rank === 3) {
    // Two Pair: make sure at least one hole card contributes, else board two-pair
    const boardSolved = Hand.solve(communityCards);
    if (boardSolved.rank === 3 && solved.rank === 3) {
      // Board already has two pair; check if we have an Ace/King kicker or pocket pair
      const holeVals = holeCards.map((c) => parseCard(c).value);
      return Math.max(...holeVals) >= 13 ? 'MEDIUM' : 'WEAK';
    }
    return 'STRONG';
  }

  if (rank === 2) {
    const holeParsed = holeCards.map(parseCard);
    const boardParsed = communityCards.map(parseCard);
    const boardValues = boardParsed.map((c) => c.value);
    const highestBoard = Math.max(...boardValues);

    const isPocketPair = holeParsed[0].value === holeParsed[1].value;
    const holeMatchesBoard = holeParsed.filter((h) => boardValues.includes(h.value));

    if (isPocketPair) {
      if (holeParsed[0].value >= highestBoard) {
        return 'STRONG'; // Overpair or Top Pair
      }
      return 'MEDIUM'; // Pocket pair below top board card
    }

    if (holeMatchesBoard.length > 0) {
      const bestPairedVal = Math.max(...holeMatchesBoard.map((h) => h.value));
      if (bestPairedVal >= highestBoard) {
        return 'STRONG'; // Top Pair
      }
      return 'MEDIUM'; // Middle or Bottom Pair
    }

    // Pair is purely on the board (player only has high card)
    return hasGoodDraw(holeCards, communityCards) ? 'MEDIUM' : 'WEAK';
  }

  // High Card
  if (hasGoodDraw(holeCards, communityCards)) {
    return 'MEDIUM';
  }
  return 'WEAK';
}

function clampRaiseAmount(targetAmount, validActions) {
  const minR = validActions.minRaiseTo;
  const maxR = validActions.maxRaiseTo;
  const clamped = Math.max(minR, Math.min(maxR, Math.floor(targetAmount)));
  // Snap cleanly to multiples of 5 unless all-in or minRaise
  if (clamped < maxR && clamped > minR) {
    const snapped = Math.round(clamped / 5) * 5;
    return Math.max(minR, Math.min(maxR, snapped));
  }
  return clamped;
}

/**
 * Guarantees the bot ALWAYS returns a strictly legal action and never exceeds its chip stack.
 */
function sanitizeDecision(decision, validActions) {
  if (!validActions) {
    return { action: 'fold' };
  }

  const fallback = validActions.canCheck ? { action: 'check' } : { action: 'fold' };
  if (!decision || !decision.action) {
    return fallback;
  }

  const act = String(decision.action).toLowerCase();

  if (act === 'fold') {
    // Never fold when checking is free
    if (validActions.canCheck) {
      return { action: 'check' };
    }
    return { action: 'fold' };
  }

  if (act === 'check') {
    return validActions.canCheck ? { action: 'check' } : fallback;
  }

  if (act === 'call') {
    if (validActions.canCall && validActions.callAmount <= validActions.playerChips) {
      return { action: 'call' };
    }
    return validActions.canCheck ? { action: 'check' } : fallback;
  }

  if (act === 'allin') {
    if (validActions.canAllIn && validActions.playerChips > 0) {
      return { action: 'allin' };
    }
    return fallback;
  }

  if (act === 'raise') {
    if (!validActions.canRaise) {
      if (validActions.canCall && validActions.callAmount <= validActions.playerChips) {
        return { action: 'call' };
      }
      return validActions.canCheck ? { action: 'check' } : fallback;
    }

    const rawAmount = Number.isFinite(decision.amount) ? decision.amount : validActions.minRaiseTo;
    const clamped = clampRaiseAmount(rawAmount, validActions);
    const additionalChips = clamped - validActions.playerBet;

    if (additionalChips <= 0) {
      return validActions.canCheck ? { action: 'check' } : { action: 'call' };
    }
    if (additionalChips >= validActions.playerChips) {
      return { action: 'allin' };
    }
    if (clamped < validActions.minRaiseTo || clamped > validActions.maxRaiseTo) {
      return { action: 'raise', amount: validActions.minRaiseTo };
    }
    return { action: 'raise', amount: clamped };
  }

  return fallback;
}

/**
 * Pure Bot AI decision engine.
 *
 * @param {Object} ctx
 * @param {string[]} ctx.holeCards
 * @param {string[]} ctx.communityCards
 * @param {string} ctx.stage - 'PRE_FLOP' | 'FLOP' | 'TURN' | 'RIVER'
 * @param {number} ctx.pot
 * @param {number} ctx.bigBlind
 * @param {Object} ctx.validActions - Output from gameEngine.getValidActions
 * @param {Function} [ctx.rng=Math.random]
 * @returns {{action: 'fold'|'check'|'call'|'raise'|'allin', amount?: number}}
 */
function decideBotAction({
  holeCards,
  communityCards = [],
  stage = 'PRE_FLOP',
  pot = 0,
  bigBlind = 20,
  validActions,
  rng = Math.random,
}) {
  if (!validActions) {
    return { action: 'fold' };
  }

  const { canCheck, canCall, callAmount, canRaise, minRaiseTo, maxRaiseTo, playerChips, currentHighestBet } =
    validActions;
  const toCall = validActions.toCall || 0;
  const effectivePot = Math.max(pot, bigBlind);
  const potRatio = toCall / effectivePot;

  let rawDecision;

  if (stage === 'PRE_FLOP' || communityCards.length < 3) {
    const tier = evaluatePreFlopTier(holeCards);
    const roll = rng();

    if (tier === 3) {
      // Premium: Raise / Re-raise or Call
      if (canRaise && roll < 0.8) {
        const target = Math.max(minRaiseTo, currentHighestBet === bigBlind ? bigBlind * 3 : Math.floor(currentHighestBet * 2.3));
        rawDecision = { action: 'raise', amount: target };
      } else if (canCall) {
        rawDecision = { action: 'call' };
      } else {
        rawDecision = { action: 'check' };
      }
    } else if (tier === 2) {
      // Strong: Light raise when cheap, Call moderate bets, Fold only to massive overbets
      if (canCheck) {
        rawDecision =
          canRaise && roll < 0.55
            ? { action: 'raise', amount: Math.max(minRaiseTo, bigBlind * 2.5) }
            : { action: 'check' };
      } else if (toCall <= bigBlind * 3) {
        if (canRaise && roll < 0.35) {
          rawDecision = { action: 'raise', amount: Math.max(minRaiseTo, Math.floor(currentHighestBet * 2.2)) };
        } else {
          rawDecision = { action: 'call' };
        }
      } else if (callAmount <= playerChips * 0.4 || potRatio <= 0.5) {
        rawDecision = { action: 'call' };
      } else {
        rawDecision = roll < 0.3 ? { action: 'call' } : { action: 'fold' };
      }
    } else if (tier === 1) {
      // Playable: Call small bets or check; occasional light raise if unopened
      if (canCheck) {
        rawDecision =
          canRaise && roll < 0.2 ? { action: 'raise', amount: minRaiseTo } : { action: 'check' };
      } else if (toCall <= bigBlind * 2 || potRatio < 0.25) {
        rawDecision = { action: 'call' };
      } else if (toCall <= bigBlind * 4 && roll < 0.35) {
        rawDecision = { action: 'call' };
      } else {
        rawDecision = { action: 'fold' };
      }
    } else {
      // Weak pre-flop: Check if free, else Fold (10% light bluff/call if affordable)
      if (canCheck) {
        rawDecision = { action: 'check' };
      } else if (roll < 0.1) {
        if (canRaise && minRaiseTo - validActions.playerBet <= playerChips * 0.25 && toCall <= bigBlind * 2) {
          rawDecision = { action: 'raise', amount: minRaiseTo };
        } else if (canCall && toCall <= bigBlind) {
          rawDecision = { action: 'call' };
        } else {
          rawDecision = { action: 'fold' };
        }
      } else {
        rawDecision = { action: 'fold' };
      }
    }
  } else {
    // Post-flop logic using pokersolver + pot ratio
    const strength = evaluatePostFlopStrength(holeCards, communityCards);
    const roll = rng();

    if (strength === 'MONSTER' || strength === 'STRONG') {
      const raiseChance = strength === 'MONSTER' ? 0.72 : 0.48;
      const sizeMultiplier = strength === 'MONSTER' ? 0.75 : 0.5;
      const desiredRaise = Math.max(
        minRaiseTo,
        currentHighestBet + Math.floor(effectivePot * sizeMultiplier)
      );

      if (canRaise && roll < raiseChance) {
        rawDecision = { action: 'raise', amount: desiredRaise };
      } else if (canCall) {
        rawDecision = { action: 'call' };
      } else if (canCheck) {
        rawDecision =
          canRaise && roll < 0.75 ? { action: 'raise', amount: desiredRaise } : { action: 'check' };
      } else {
        rawDecision = { action: 'call' };
      }
    } else if (strength === 'MEDIUM') {
      // Medium hand: prefer Check or Call if bet < 25% Pot
      if (canCheck) {
        rawDecision =
          canRaise && roll < 0.12
            ? { action: 'raise', amount: Math.max(minRaiseTo, Math.floor(effectivePot * 0.35)) }
            : { action: 'check' };
      } else if (canCall && toCall < effectivePot * 0.25) {
        rawDecision = { action: 'call' };
      } else {
        rawDecision = { action: 'fold' };
      }
    } else {
      // Weak hand: prefer Check or Fold, with 10% probability of light Bluff
      if (canCheck) {
        if (canRaise && roll < 0.1 && minRaiseTo - validActions.playerBet <= playerChips * 0.35) {
          const bluffBet = Math.max(minRaiseTo, Math.floor(effectivePot * 0.45));
          rawDecision = { action: 'raise', amount: Math.min(bluffBet, maxRaiseTo) };
        } else {
          rawDecision = { action: 'check' };
        }
      } else if (roll < 0.1) {
        // 10% light bluff
        if (canRaise && minRaiseTo - validActions.playerBet <= playerChips * 0.3) {
          rawDecision = { action: 'raise', amount: minRaiseTo };
        } else if (canCall && toCall < effectivePot * 0.25) {
          rawDecision = { action: 'call' };
        } else {
          rawDecision = { action: 'fold' };
        }
      } else {
        rawDecision = { action: 'fold' };
      }
    }
  }

  return sanitizeDecision(rawDecision, validActions);
}

module.exports = {
  BOT_DELAY_MIN_MS,
  BOT_DELAY_MAX_MS,
  BOT_FAST_DELAY_MS,
  getBotDelayMs,
  evaluatePreFlopTier,
  evaluatePostFlopStrength,
  sanitizeDecision,
  decideBotAction,
};
