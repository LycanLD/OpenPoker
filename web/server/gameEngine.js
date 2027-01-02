const { createDeck, shuffleDeck, secureRandom, dealCards } = require('./deck');
const { calculatePots, resolveShowdown } = require('./potManager');

const MAX_SEATS = 6;
const STARTING_CHIPS = 1000;
const SMALL_BLIND = 10;
const BIG_BLIND = 20;

const STAGES = {
  WAITING: 'WAITING',
  PRE_FLOP: 'PRE_FLOP',
  FLOP: 'FLOP',
  TURN: 'TURN',
  RIVER: 'RIVER',
  SHOWDOWN: 'SHOWDOWN',
};

function createGameState(options = {}) {
  return {
    seats: Array(MAX_SEATS).fill(null),
    stage: STAGES.WAITING,
    handNumber: 0,
    smallBlind: options.smallBlind || SMALL_BLIND,
    bigBlind: options.bigBlind || BIG_BLIND,
    startingChips: options.startingChips || STARTING_CHIPS,
    deck: [],
    communityCards: [],
    dealerSeatIndex: null,
    smallBlindSeatIndex: null,
    bigBlindSeatIndex: null,
    currentTurnSeatIndex: null,
    currentHighestBet: 0,
    minRaise: options.bigBlind || BIG_BLIND,
    pot: 0,
    pots: [],
    foldedOutPlayers: [],
    awaitingRunout: false,
    showdownResult: null,
  };
}

function createPlayer({ id, name, socketId = null, accountId = null, isBot = false, seatIndex, chips = STARTING_CHIPS, startingChips = chips }) {
  return {
    id,
    name,
    socketId,
    accountId,
    isBot,
    seatIndex,
    chips,
    startingChips,
    connected: isBot ? true : Boolean(socketId),
    holeCards: [],
    currentBet: 0,
    totalContribution: 0,
    folded: false,
    allIn: false,
    hasActed: false,
    lockedOutOfRaise: false,
    inHand: false,
    lastAction: null,
  };
}

function getSeatedPlayers(state) {
  return state.seats.filter(Boolean);
}

function getPlayersInHand(state) {
  return state.seats.filter((p) => p && p.inHand);
}

function getActiveNonFoldedPlayers(state) {
  return state.seats.filter((p) => p && p.inHand && !p.folded);
}

function getPlayersWhoCanAct(state) {
  return state.seats.filter((p) => p && p.inHand && !p.folded && !p.allIn);
}

function findNextSeat(seats, fromIndex, predicate) {
  for (let step = 1; step <= MAX_SEATS; step += 1) {
    const idx = (fromIndex + step) % MAX_SEATS;
    const player = seats[idx];
    if (player && predicate(player, idx)) {
      return idx;
    }
  }
  return null;
}

function postChips(state, player, amount) {
  const actual = Math.max(0, Math.min(amount, player.chips));
  player.chips -= actual;
  player.currentBet += actual;
  player.totalContribution += actual;
  state.pot += actual;
  if (player.chips === 0) {
    player.allIn = true;
  }
  return actual;
}

function updateLivePots(state) {
  const participants = [
    ...state.seats.filter((p) => p && p.totalContribution > 0),
    ...(state.foldedOutPlayers || []).filter((p) => p.totalContribution > 0),
  ];
  state.pots = calculatePots(participants);
  state.pot = participants.reduce((sum, p) => sum + p.totalContribution, 0);
}

function startNewHand(state, rng = secureRandom) {
  const eligible = state.seats.filter((p) => p && p.chips > 0);
  if (eligible.length < 2) {
    return { ok: false, error: 'Cần ít nhất 2 người chơi có chip để bắt đầu ván mới.' };
  }

  state.handNumber += 1;
  state.deck = shuffleDeck(createDeck(), rng);
  state.communityCards = [];
  state.currentHighestBet = 0;
  state.minRaise = state.bigBlind;
  state.pot = 0;
  state.pots = [];
  state.foldedOutPlayers = [];
  state.awaitingRunout = false;
  state.showdownResult = null;
  state.stage = STAGES.PRE_FLOP;

  for (const p of state.seats) {
    if (!p) continue;
    p.holeCards = [];
    p.currentBet = 0;
    p.totalContribution = 0;
    p.hasActed = false;
    p.lockedOutOfRaise = false;
    p.lastAction = null;
    if (p.chips > 0) {
      p.inHand = true;
      p.folded = false;
      p.allIn = false;
    } else {
      p.inHand = false;
      p.folded = true;
      p.allIn = false;
    }
  }

  // Rotate dealer clockwise among eligible players
  if (state.dealerSeatIndex === null) {
    state.dealerSeatIndex = eligible[0].seatIndex;
  } else {
    state.dealerSeatIndex = findNextSeat(state.seats, state.dealerSeatIndex, (p) => p.inHand);
  }

  const inHandCount = eligible.length;
  if (inHandCount === 2) {
    // Heads-up rule: Dealer is Small Blind, opponent is Big Blind
    state.smallBlindSeatIndex = state.dealerSeatIndex;
    state.bigBlindSeatIndex = findNextSeat(state.seats, state.dealerSeatIndex, (p) => p.inHand);
  } else {
    state.smallBlindSeatIndex = findNextSeat(state.seats, state.dealerSeatIndex, (p) => p.inHand);
    state.bigBlindSeatIndex = findNextSeat(state.seats, state.smallBlindSeatIndex, (p) => p.inHand);
  }

  // Deal 2 hole cards to each player in hand
  for (const p of state.seats) {
    if (p && p.inHand) {
      p.holeCards = dealCards(state.deck, 2);
    }
  }

  // Post Small Blind & Big Blind
  const sbPlayer = state.seats[state.smallBlindSeatIndex];
  const bbPlayer = state.seats[state.bigBlindSeatIndex];

  const sbPosted = postChips(state, sbPlayer, state.smallBlind);
  sbPlayer.lastAction = sbPlayer.allIn ? `All-In ${sbPosted}` : `SB ${sbPosted}`;

  const bbPosted = postChips(state, bbPlayer, state.bigBlind);
  bbPlayer.lastAction = bbPlayer.allIn ? `All-In ${bbPosted}` : `BB ${bbPosted}`;

  state.currentHighestBet = Math.max(sbPlayer.currentBet, bbPlayer.currentBet);
  state.minRaise = state.bigBlind;
  updateLivePots(state);

  // Determine first player to act pre-flop
  const firstToActAnchor = inHandCount === 2 ? state.bigBlindSeatIndex : state.bigBlindSeatIndex;
  const firstSeat = findNextSeat(
    state.seats,
    firstToActAnchor,
    (p) => p.inHand && !p.folded && !p.allIn
  );

  // Check if everyone (or all but one who already matched bet) is already all-in from blinds
  const canAct = getPlayersWhoCanAct(state);
  if (canAct.length === 0 || (canAct.length === 1 && canAct[0].currentBet >= state.currentHighestBet)) {
    state.currentTurnSeatIndex = null;
    state.awaitingRunout = true;
  } else {
    state.currentTurnSeatIndex = firstSeat;
  }

  return { ok: true };
}

function getValidActions(state, playerId) {
  if (
    state.stage === STAGES.WAITING ||
    state.stage === STAGES.SHOWDOWN ||
    state.currentTurnSeatIndex === null
  ) {
    return null;
  }

  const player = state.seats[state.currentTurnSeatIndex];
  if (!player || player.id !== playerId || !player.inHand || player.folded || player.allIn) {
    return null;
  }

  const toCall = Math.max(0, state.currentHighestBet - player.currentBet);
  const canCheck = toCall === 0;
  const callAmount = Math.min(toCall, player.chips);
  const canCall = toCall > 0 && player.chips > 0;
  const maxRaiseTo = player.currentBet + player.chips;
  const raiseStep = state.currentHighestBet === 0 ? state.bigBlind : state.minRaise;
  const rawMinRaiseTo = state.currentHighestBet + raiseStep;
  const minRaiseTo = Math.min(maxRaiseTo, rawMinRaiseTo);

  const canRaise =
    !player.lockedOutOfRaise &&
    player.chips > toCall &&
    maxRaiseTo > state.currentHighestBet;

  return {
    canFold: true,
    canCheck,
    canCall,
    callAmount,
    toCall,
    canRaise,
    minRaiseTo: canRaise ? minRaiseTo : 0,
    maxRaiseTo: canRaise ? maxRaiseTo : 0,
    canAllIn: player.chips > 0,
    allInAmount: player.chips,
    playerBet: player.currentBet,
    playerChips: player.chips,
    currentHighestBet: state.currentHighestBet,
    pot: state.pot,
  };
}

function isBettingRoundComplete(state) {
  const canAct = getPlayersWhoCanAct(state);
  if (canAct.length === 0) return true;
  return canAct.every((p) => p.hasActed && p.currentBet === state.currentHighestBet);
}

function resetStreetBets(state) {
  for (const p of state.seats) {
    if (!p) continue;
    p.currentBet = 0;
    p.hasActed = false;
    p.lockedOutOfRaise = false;
    if (p.inHand && !p.folded && !p.allIn) {
      p.lastAction = null;
    }
  }
  state.currentHighestBet = 0;
  state.minRaise = state.bigBlind;
}

function dealNextStreetCards(state) {
  if (state.stage === STAGES.PRE_FLOP) {
    state.stage = STAGES.FLOP;
    state.communityCards.push(...dealCards(state.deck, 3));
  } else if (state.stage === STAGES.FLOP) {
    state.stage = STAGES.TURN;
    state.communityCards.push(...dealCards(state.deck, 1));
  } else if (state.stage === STAGES.TURN) {
    state.stage = STAGES.RIVER;
    state.communityCards.push(...dealCards(state.deck, 1));
  }
}

function finishHand(state) {
  updateLivePots(state);
  state.stage = STAGES.SHOWDOWN;
  state.currentTurnSeatIndex = null;
  state.awaitingRunout = false;

  const seatedInHand = getPlayersInHand(state);
  const allParticipants = [...seatedInHand, ...(state.foldedOutPlayers || [])];
  const result = resolveShowdown({
    players: allParticipants,
    communityCards: state.communityCards,
    dealerSeatIndex: state.dealerSeatIndex,
    maxSeats: MAX_SEATS,
  });

  // Apply chip payouts to seated players
  for (const p of seatedInHand) {
    const won = result.payouts[p.id] || 0;
    if (won > 0) {
      p.chips += won;
    }
  }

  state.showdownResult = result;
  return result;
}

function advanceStreet(state) {
  if (state.stage === STAGES.RIVER) {
    finishHand(state);
    return { finished: true, awaitingRunout: false };
  }

  resetStreetBets(state);
  dealNextStreetCards(state);

  const canAct = getPlayersWhoCanAct(state);
  if (canAct.length <= 1) {
    state.currentTurnSeatIndex = null;
    state.awaitingRunout = true;
    return { finished: false, awaitingRunout: true };
  }

  // Post-flop: first active player left of Dealer (works for both Heads-Up and 3-6 players,
  // because in Heads-Up Dealer=SB so left of Dealer is BB!)
  state.currentTurnSeatIndex = findNextSeat(
    state.seats,
    state.dealerSeatIndex,
    (p) => p.inHand && !p.folded && !p.allIn
  );
  state.awaitingRunout = false;
  return { finished: false, awaitingRunout: false };
}

/**
 * Advances one board street during an all-in runout, or completes Showdown once River is dealt.
 */
function advanceRunoutStep(state) {
  if (!state.awaitingRunout) {
    return { finished: state.stage === STAGES.SHOWDOWN };
  }

  if (state.stage === STAGES.RIVER) {
    finishHand(state);
    return { finished: true };
  }

  resetStreetBets(state);
  dealNextStreetCards(state);

  if (state.stage === STAGES.RIVER) {
    // River is now dealt; one final step or immediate showdown
    finishHand(state);
    return { finished: true };
  }

  return { finished: false };
}

function applyAction(state, playerId, action, raiseToAmount = 0) {
  const valid = getValidActions(state, playerId);
  if (!valid) {
    return { ok: false, error: 'Không phải lượt hành động của bạn.' };
  }

  const player = state.seats[state.currentTurnSeatIndex];
  const normalizedAction = String(action || '').toLowerCase();

  if (normalizedAction === 'fold') {
    player.folded = true;
    player.hasActed = true;
    player.lastAction = 'Fold';
  } else if (normalizedAction === 'check') {
    if (!valid.canCheck) {
      return { ok: false, error: 'Không thể Check khi đang có mức cược cần theo.' };
    }
    player.hasActed = true;
    player.lastAction = 'Check';
  } else if (normalizedAction === 'call') {
    if (!valid.canCall) {
      if (valid.canCheck) {
        player.hasActed = true;
        player.lastAction = 'Check';
      } else {
        return { ok: false, error: 'Không thể Call lúc này.' };
      }
    } else {
      const paid = postChips(state, player, valid.callAmount);
      player.hasActed = true;
      player.lastAction = player.allIn ? `All-In ${player.currentBet}` : `Call ${paid}`;
    }
  } else if (normalizedAction === 'allin' || normalizedAction === 'all-in') {
    if (!valid.canAllIn) {
      return { ok: false, error: 'Bạn không còn chip để All-In.' };
    }
    const prevHighest = state.currentHighestBet;
    postChips(state, player, player.chips);
    player.hasActed = true;
    player.lastAction = `All-In ${player.currentBet}`;

    if (player.currentBet > prevHighest) {
      const raiseDelta = player.currentBet - prevHighest;
      state.currentHighestBet = player.currentBet;
      if (raiseDelta >= state.minRaise) {
        state.minRaise = raiseDelta;
        for (const other of state.seats) {
          if (other && other.id !== player.id && other.inHand && !other.folded && !other.allIn) {
            other.hasActed = false;
            other.lockedOutOfRaise = false;
          }
        }
      } else {
        // Short all-in: does not reopen raising for players who already acted
        for (const other of state.seats) {
          if (other && other.id !== player.id && other.inHand && !other.folded && !other.allIn) {
            if (other.hasActed) {
              other.lockedOutOfRaise = true;
            }
          }
        }
      }
    }
  } else if (normalizedAction === 'raise' || normalizedAction === 'bet') {
    if (!valid.canRaise) {
      return { ok: false, error: 'Không thể Raise lúc này.' };
    }
    const targetBet = Math.floor(Number(raiseToAmount));
    if (!Number.isFinite(targetBet) || targetBet < valid.minRaiseTo || targetBet > valid.maxRaiseTo) {
      return {
        ok: false,
        error: `Mức cược phải từ ${valid.minRaiseTo} đến ${valid.maxRaiseTo}.`,
      };
    }

    const prevHighest = state.currentHighestBet;
    const needed = targetBet - player.currentBet;
    postChips(state, player, needed);
    player.hasActed = true;

    const raiseDelta = player.currentBet - prevHighest;
    state.currentHighestBet = player.currentBet;
    if (raiseDelta >= state.minRaise) {
      state.minRaise = raiseDelta;
      for (const other of state.seats) {
        if (other && other.id !== player.id && other.inHand && !other.folded && !other.allIn) {
          other.hasActed = false;
          other.lockedOutOfRaise = false;
        }
      }
    } else {
      for (const other of state.seats) {
        if (other && other.id !== player.id && other.inHand && !other.folded && !other.allIn) {
          if (other.hasActed) {
            other.lockedOutOfRaise = true;
          }
        }
      }
    }

    player.lastAction = player.allIn
      ? `All-In ${player.currentBet}`
      : prevHighest === 0
      ? `Bet ${player.currentBet}`
      : `Raise ${player.currentBet}`;
  } else {
    return { ok: false, error: `Hành động không hợp lệ: ${action}` };
  }

  updateLivePots(state);

  // Check if only 1 non-folded player remains -> immediate win
  const nonFolded = getActiveNonFoldedPlayers(state);
  if (nonFolded.length <= 1) {
    finishHand(state);
    return { ok: true, handFinished: true, awaitingRunout: false };
  }

  // Check if betting round finished
  if (isBettingRoundComplete(state)) {
    const canAct = getPlayersWhoCanAct(state);
    if (canAct.length <= 1) {
      // Everyone else is all-in or folded
      if (state.stage === STAGES.RIVER) {
        finishHand(state);
        return { ok: true, handFinished: true, awaitingRunout: false };
      }
      state.currentTurnSeatIndex = null;
      state.awaitingRunout = true;
      return { ok: true, handFinished: false, awaitingRunout: true };
    }

    const adv = advanceStreet(state);
    return { ok: true, handFinished: adv.finished, awaitingRunout: adv.awaitingRunout };
  }

  // Otherwise advance turn to next player who can act
  const nextSeat = findNextSeat(
    state.seats,
    state.currentTurnSeatIndex,
    (p) => p.inHand && !p.folded && !p.allIn
  );
  state.currentTurnSeatIndex = nextSeat;

  return { ok: true, handFinished: false, awaitingRunout: false };
}

module.exports = {
  MAX_SEATS,
  STARTING_CHIPS,
  SMALL_BLIND,
  BIG_BLIND,
  STAGES,
  createGameState,
  createPlayer,
  getSeatedPlayers,
  getPlayersInHand,
  getActiveNonFoldedPlayers,
  getPlayersWhoCanAct,
  isBettingRoundComplete,
  startNewHand,
  getValidActions,
  applyAction,
  advanceStreet,
  advanceRunoutStep,
  finishHand,
};
