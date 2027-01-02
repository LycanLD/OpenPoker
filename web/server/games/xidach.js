const { createDeck, shuffleDeck, dealCards, parseCard, secureRandom } = require('../deck');
const { createPlayer } = require('../gameEngine');

const MAX_SEATS = 6;
const STARTING_CHIPS = 1000;
const BET_AMOUNT = 50;
const STAGES = { WAITING: 'WAITING', PLAYING: 'PLAYING', REVEAL: 'REVEAL', SHOWDOWN: 'SHOWDOWN' };

function createGameState(options = {}) {
  return {
    gameType: 'xidach',
    maxSeats: MAX_SEATS,
    seats: Array(MAX_SEATS).fill(null),
    stage: STAGES.WAITING,
    handNumber: 0,
    smallBlind: options.smallBlind || 10,
    bigBlind: options.bigBlind || 20,
    startingChips: options.startingChips || STARTING_CHIPS,
    betAmount: options.betAmount || BET_AMOUNT,
    dealerSeatIndex: null,
    turnDirection: 1,
    currentTurnSeatIndex: null,
    deck: [],
    pot: 0,
    showdownResult: null,
  };
}

function getSeatedPlayers(game) {
  return game.seats.filter(Boolean);
}

function findNextSeat(seats, fromIndex, predicate, direction = 1) {
  const total = seats.length;
  for (let step = 1; step <= total; step += 1) {
    const idx = (((fromIndex + step * direction) % total) + total) % total;
    const player = seats[idx];
    if (player && predicate(player, idx)) return idx;
  }
  return null;
}

function findActiveFrom(game, startSeat, includeStart) {
  const direction = game.turnDirection || 1;
  const total = game.seats.length;
  const startStep = includeStart ? 0 : 1;
  for (let step = startStep; step < total + startStep; step += 1) {
    const idx = (((startSeat + step * direction) % total) + total) % total;
    const p = game.seats[idx];
    if (p && p.inHand && p.xdStatus === 'playing' && !p.folded) return idx;
  }
  return null;
}

function cardPoints(card) {
  const { rank } = parseCard(card);
  if (rank === 'A') return 1;
  if (rank === 'T' || rank === 'J' || rank === 'Q' || rank === 'K') return 10;
  return Number(rank);
}

function evaluateHand(cards = []) {
  let total = 0;
  let aces = 0;
  for (const card of cards) {
    const pts = cardPoints(card);
    total += pts;
    if (card[0] === 'A') aces += 1;
  }
  while (aces > 0 && total + 10 <= 21) {
    total += 10;
    aces -= 1;
  }
  const ranks = cards.map((card) => card[0]);
  let kind = 'normal';
  let rankStrength = 1;
  let label = `${total}`;
  let bust = false;
  if (total > 21) {
    kind = 'bust';
    rankStrength = 0;
    label = 'Quắc';
    bust = true;
  } else if (cards.length === 2 && ranks.every((rank) => rank === 'A')) {
    kind = 'xibang';
    rankStrength = 4;
    label = 'Xì bàn';
    total = 21;
  } else if (
    cards.length === 2 &&
    ranks.includes('A') &&
    ranks.some((rank) => ['T', 'J', 'Q', 'K'].includes(rank))
  ) {
    kind = 'xidach';
    rankStrength = 3;
    label = 'Xì dách';
    total = 21;
  } else if (cards.length === 5) {
    kind = 'ngulinh';
    rankStrength = 2;
    label = 'Ngũ linh';
  }
  return { total, kind, rankStrength, label, bust };
}

function compareHands(a, b) {
  if (a.rankStrength !== b.rankStrength) return a.rankStrength > b.rankStrength ? 1 : -1;
  if (a.kind === 'ngulinh' && b.kind === 'ngulinh') {
    if (a.total !== b.total) return a.total < b.total ? 1 : -1;
  } else if (a.kind === 'normal' && b.kind === 'normal') {
    if (a.total !== b.total) return a.total > b.total ? 1 : -1;
  }
  return 0;
}

function currentDealer(game) {
  return game.dealerSeatIndex !== null ? game.seats[game.dealerSeatIndex] : null;
}

function isSpecialHand(cards = []) {
  const kind = evaluateHand(cards).kind;
  return kind === 'xibang' || kind === 'xidach';
}

function beginReveal(game) {
  const dealer = currentDealer(game);
  if (!dealer || !dealer.inHand) {
    for (const p of getSeatedPlayers(game)) p.revealed = Boolean(p.inHand);
    finishHand(game);
    return;
  }
  game.stage = STAGES.REVEAL;
  game.currentTurnSeatIndex = game.dealerSeatIndex;
  for (const p of getSeatedPlayers(game)) {
    p.revealed = Boolean(p.inHand && isSpecialHand(p.holeCards));
  }
  dealer.lastAction = 'Lật bài';
}

function finishHand(game) {
  const dealer = currentDealer(game);
  const dealerHand = dealer ? evaluateHand(dealer.holeCards) : { rankStrength: 0, total: 0, kind: 'bust', label: 'Quắc' };
  const payouts = {};
  const net = {};
  const winners = [];
  const results = [];
  let dealerNet = 0;

  if (dealer) {
    results.push({
      playerId: dealer.id,
      name: dealer.name,
      seatIndex: dealer.seatIndex,
      isDealer: true,
      cards: [...dealer.holeCards],
      total: dealerHand.total,
      label: dealerHand.label,
      kind: dealerHand.kind,
    });
  }

  for (const player of getSeatedPlayers(game)) {
    if (!player || player.seatIndex === game.dealerSeatIndex || !player.inHand) continue;
    const stake = Number(player.totalContribution || 0);
    const hand = evaluateHand(player.holeCards);
    const cmp = compareHands(hand, dealerHand);
    let outcome = 'lose';
    if (hand.kind === 'bust' && dealerHand.kind === 'bust') {
      outcome = 'lose';
    } else if (cmp > 0) {
      outcome = 'win';
    } else if (cmp === 0) {
      outcome = 'push';
    }

    let payout = 0;
    let playerNet = 0;
    if (outcome === 'win') {
      const mult = hand.kind === 'xibang' ? 3 : hand.kind === 'xidach' || hand.kind === 'ngulinh' ? 2 : 1;
      const profit = Math.min(stake * mult, Math.max(0, dealer ? dealer.chips : 0));
      if (dealer) dealer.chips -= profit;
      player.chips += stake + profit;
      payout = stake + profit;
      playerNet = profit;
      dealerNet -= profit;
      winners.push(player.id);
      player.lastAction = `Thắng +${profit}`;
    } else if (outcome === 'push') {
      player.chips += stake;
      payout = stake;
      playerNet = 0;
      player.lastAction = 'Hoà';
    } else {
      if (dealer) dealer.chips += stake;
      dealerNet += stake;
      payout = 0;
      playerNet = -stake;
      player.lastAction = 'Thua';
    }
    if (stake > 0) game.pot = Math.max(0, game.pot - stake);
    payouts[player.id] = payout;
    net[player.id] = playerNet;
    results.push({
      playerId: player.id,
      name: player.name,
      seatIndex: player.seatIndex,
      isDealer: false,
      cards: [...player.holeCards],
      total: hand.total,
      label: hand.label,
      kind: hand.kind,
      outcome,
      bet: stake,
      net: playerNet,
    });
  }

  if (dealer) {
    payouts[dealer.id] = Math.max(0, dealerNet);
    net[dealer.id] = dealerNet;
    results[0].outcome = dealerNet >= 0 ? 'win' : 'lose';
    results[0].net = dealerNet;
  }
  for (const p of getSeatedPlayers(game)) {
    if (p.inHand) p.revealed = true;
  }
  game.pot = 0;
  game.currentTurnSeatIndex = null;
  game.stage = STAGES.SHOWDOWN;
  game.showdownResult = {
    isShowdownRevealed: true,
    payouts,
    net,
    winners,
    results,
  };
  return game.showdownResult;
}

function advanceTurn(game) {
  const direction = game.turnDirection || 1;
  const from = game.currentTurnSeatIndex === null ? game.dealerSeatIndex : game.currentTurnSeatIndex;
  const nextSeat = findNextSeat(
    game.seats,
    from,
    (p) => p.inHand && p.xdStatus === 'playing' && !p.folded,
    direction
  );
  if (nextSeat === null) {
    beginReveal(game);
    return;
  }
  game.currentTurnSeatIndex = nextSeat;
}

function startNewHand(game, rng = secureRandom) {
  const eligible = getSeatedPlayers(game).filter((p) => p.chips > 0);
  if (eligible.length < 2) {
    return { ok: false, error: 'Cần ít nhất 2 người chơi có chip để bắt đầu ván mới.' };
  }

  game.handNumber += 1;
  game.deck = shuffleDeck(createDeck(), rng);
  game.pot = 0;
  game.showdownResult = null;
  game.stage = STAGES.PLAYING;
  game.currentTurnSeatIndex = null;

  for (const p of game.seats) {
    if (!p) continue;
    p.holeCards = [];
    p.currentBet = 0;
    p.totalContribution = 0;
    p.folded = false;
    p.allIn = false;
    p.revealed = false;
    p.lastAction = null;
    p.inHand = p.chips > 0;
    p.xdStatus = p.inHand ? 'playing' : 'out';
  }

  const dealerPick = Math.min(eligible.length - 1, Math.floor(rng() * eligible.length));
  game.dealerSeatIndex = eligible[dealerPick].seatIndex;
  game.turnDirection = rng() < 0.5 ? -1 : 1;

  for (const p of game.seats) {
    if (!p || !p.inHand) continue;
    p.holeCards = dealCards(game.deck, 2);
  }

  for (const p of game.seats) {
    if (!p || !p.inHand) continue;
    if (p.seatIndex === game.dealerSeatIndex) {
      p.lastAction = 'Nhà cái';
      continue;
    }
    const bet = Math.min(p.chips, game.betAmount);
    p.chips -= bet;
    p.currentBet = bet;
    p.totalContribution = bet;
    game.pot += bet;
    p.lastAction = `Cược ${bet}`;
  }

  let dealerSpecial = false;
  for (const p of game.seats) {
    if (!p || !p.inHand) continue;
    const hand = evaluateHand(p.holeCards);
    if (hand.kind === 'xibang' || hand.kind === 'xidach') {
      p.xdStatus = 'done';
      p.revealed = true;
      p.lastAction = hand.label;
      if (p.seatIndex === game.dealerSeatIndex) dealerSpecial = true;
    }
  }
  if (dealerSpecial) {
    finishHand(game);
    return { ok: true };
  }

  const firstSeat = findActiveFrom(game, game.dealerSeatIndex, true);
  if (firstSeat === null) {
    beginReveal(game);
  } else {
    game.currentTurnSeatIndex = firstSeat;
  }
  return { ok: true };
}

function getValidActions(game, playerId) {
  if (game.stage === STAGES.PLAYING && game.currentTurnSeatIndex !== null) {
    const player = game.seats[game.currentTurnSeatIndex];
    if (!player || player.id !== playerId || !player.inHand || player.folded || player.xdStatus !== 'playing') {
      return null;
    }
    const hand = evaluateHand(player.holeCards);
    return {
      type: 'xidach',
      canHit: player.holeCards.length < 5,
      canStand: hand.total >= 16 && hand.total <= 21,
      total: hand.total,
      cardCount: player.holeCards.length,
      bet: player.totalContribution,
      isDealer: player.seatIndex === game.dealerSeatIndex,
    };
  }
  if (game.stage === STAGES.REVEAL) {
    const dealer = currentDealer(game);
    if (!dealer || dealer.id !== playerId) return null;
    const targets = getSeatedPlayers(game)
      .filter((p) => p.inHand && p.seatIndex !== game.dealerSeatIndex && !p.revealed)
      .map((p) => ({ id: p.id, name: p.name, seatIndex: p.seatIndex }));
    return {
      type: 'xidach-reveal',
      targets,
      canRevealSelf: dealer.inHand && !dealer.revealed && targets.length === 0,
    };
  }
  return null;
}

function applyAction(game, playerId, action, amount = 0, extra = {}) {
  const valid = getValidActions(game, playerId);
  if (!valid) return { ok: false, error: 'Không phải lượt hành động của bạn.' };
  const normalized = String(action || '').toLowerCase();

  if (valid.type === 'xidach-reveal') {
    const dealer = currentDealer(game);
    if (normalized === 'reveal_self') {
      if (!valid.canRevealSelf) {
        return { ok: false, error: 'Hãy lật bài của tất cả nhà con trước.' };
      }
      if (dealer) {
        dealer.revealed = true;
        dealer.lastAction = 'Lật bài';
      }
      finishHand(game);
      return { ok: true };
    }
    if (normalized.startsWith('reveal:')) {
      const targetId = String(action).slice(7);
      const target = game.seats.find((p) => p && p.id === targetId);
      if (!target || !target.inHand || target.seatIndex === game.dealerSeatIndex || target.revealed) {
        return { ok: false, error: 'Không thể lật bài người chơi này.' };
      }
      target.revealed = true;
      target.lastAction = 'Đã lật';
      return { ok: true };
    }
    return { ok: false, error: 'Hành động lật bài không hợp lệ.' };
  }

  const player = game.seats[game.currentTurnSeatIndex];

  if (normalized === 'hit' || normalized === 'draw' || normalized === 'rut') {
    if (!valid.canHit) return { ok: false, error: 'Bạn đã có tối đa 5 lá bài.' };
    if (game.deck.length === 0) return { ok: false, error: 'Bộ bài đã hết.' };
    player.holeCards.push(dealCards(game.deck, 1)[0]);
    const hand = evaluateHand(player.holeCards);
    if (hand.bust) {
      player.xdStatus = 'done';
      player.lastAction = 'Dằn';
      advanceTurn(game);
    } else if (player.holeCards.length >= 5) {
      player.xdStatus = 'done';
      player.lastAction = 'Dằn';
      advanceTurn(game);
    } else {
      player.lastAction = 'Rút';
    }
    return { ok: true };
  }

  if (normalized === 'stand' || normalized === 'dan' || normalized === 'dung') {
    const hand = evaluateHand(player.holeCards);
    if (hand.total < 16) return { ok: false, error: 'Bạn cần ít nhất 16 điểm mới được dằn.' };
    if (hand.total > 21) return { ok: false, error: 'Bài đã quắc.' };
    player.xdStatus = 'done';
    player.lastAction = 'Dằn';
    advanceTurn(game);
    return { ok: true };
  }

  return { ok: false, error: `Hành động không hợp lệ: ${action}` };
}

function decideBotAction(game, botId) {
  const valid = getValidActions(game, botId);
  if (!valid) return null;
  if (valid.type === 'xidach-reveal') {
    if (valid.targets.length > 0) {
      return { action: `reveal:${valid.targets[0].id}` };
    }
    return valid.canRevealSelf ? { action: 'reveal_self' } : null;
  }
  if (valid.total < 16 || !valid.canStand) {
    return valid.canHit ? { action: 'hit' } : { action: 'stand' };
  }
  if (!valid.canHit) return { action: 'stand' };
  const hitChance = { 16: 0.55, 17: 0.38, 18: 0.24, 19: 0.14, 20: 0.06, 21: 0 }[valid.total] ?? 0.1;
  return secureRandom() < hitChance ? { action: 'hit' } : { action: 'stand' };
}

function getTimeoutAction(game, playerId) {
  return decideBotAction(game, playerId) || { action: 'stand' };
}

function removePlayer(game, player) {
  if (!player) return;
  if (game.stage === STAGES.WAITING || game.stage === STAGES.SHOWDOWN) {
    player.inHand = false;
    return;
  }
  const wasDealer = player.seatIndex === game.dealerSeatIndex;
  const wasTurn = game.currentTurnSeatIndex === player.seatIndex;
  player.inHand = false;
  player.folded = true;
  player.xdStatus = 'out';
  if (wasDealer) {
    const candidates = getSeatedPlayers(game).filter((p) => p.inHand);
    if (candidates.length === 0) {
      finishHand(game);
      return;
    }
    game.dealerSeatIndex = candidates[0].seatIndex;
  }
  if (game.stage === STAGES.REVEAL) {
    const dealer = currentDealer(game);
    if (!dealer) {
      finishHand(game);
      return;
    }
    game.currentTurnSeatIndex = game.dealerSeatIndex;
    const remainingTargets = getSeatedPlayers(game).filter(
      (p) => p.inHand && p.seatIndex !== game.dealerSeatIndex && !p.revealed
    );
    if (remainingTargets.length === 0 && dealer.revealed) finishHand(game);
    return;
  }
  if (wasTurn) {
    advanceTurn(game);
  } else if (findActiveFrom(game, game.currentTurnSeatIndex ?? game.dealerSeatIndex, true) === null) {
    beginReveal(game);
  }
}

function serializeRoomForPlayer(room, recipientPlayerId) {
  const game = room.game;
  const revealAll = game.stage === STAGES.SHOWDOWN;
  const resultsById = new Map((game.showdownResult?.results || []).map((item) => [item.playerId, item]));
  const seats = game.seats.map((p) => {
    if (!p) return null;
    const isSelf = p.id === recipientPlayerId;
    const isDealer = p.seatIndex === game.dealerSeatIndex;
    const showCards = isSelf || revealAll || Boolean(p.revealed);
    const hand = showCards ? evaluateHand(p.holeCards) : null;
    const result = resultsById.get(p.id);
    return {
      id: p.id,
      name: p.name,
      isBot: p.isBot,
      seatIndex: p.seatIndex,
      chips: p.chips,
      connected: p.connected,
      currentBet: p.currentBet,
      totalContribution: p.totalContribution,
      folded: Boolean(p.folded),
      allIn: false,
      inHand: Boolean(p.inHand),
      lastAction: p.lastAction,
      hasCards: p.holeCards.length > 0,
      cardCount: p.holeCards.length,
      holeCards: showCards ? [...p.holeCards] : null,
      handValue: hand ? hand.total : null,
      handLabel: hand ? hand.label : null,
      handKind: hand ? hand.kind : null,
      revealed: Boolean(p.revealed),
      isHost: p.id === room.hostId,
      isDealer,
      isWinner: Boolean(result && result.outcome === 'win' && !result.isDealer),
      result: result || null,
    };
  });
  const activeTurnPlayer = game.currentTurnSeatIndex !== null ? game.seats[game.currentTurnSeatIndex] : null;
  return {
    roomCode: room.code,
    gameType: 'xidach',
    hostId: room.hostId,
    myPlayerId: recipientPlayerId,
    stage: game.stage,
    handNumber: game.handNumber,
    smallBlind: game.smallBlind,
    bigBlind: game.bigBlind,
    startingChips: game.startingChips,
    betAmount: game.betAmount,
    pot: game.pot,
    dealerSeatIndex: game.dealerSeatIndex,
    dealerPlayerId: currentDealer(game)?.id || null,
    turnDirection: game.turnDirection || 1,
    currentTurnSeatIndex: game.currentTurnSeatIndex,
    currentTurnPlayerId: activeTurnPlayer ? activeTurnPlayer.id : null,
    seats,
    validActions: getValidActions(game, recipientPlayerId),
    showdownResult: game.showdownResult,
    turnDeadline: room.turnDeadline,
    turnDurationMs: room.turnDurationMs,
    nextHandDeadline: room.nextHandDeadline,
    serverTime: Date.now(),
    canStartGame: getSeatedPlayers(game).filter((p) => p.chips > 0 || p.isBot).length >= 2,
    maxSeats: MAX_SEATS,
  };
}

module.exports = {
  MAX_SEATS,
  STARTING_CHIPS,
  STAGES,
  createGameState,
  createPlayer,
  getSeatedPlayers,
  startNewHand,
  getValidActions,
  applyAction,
  decideBotAction,
  getTimeoutAction,
  removePlayer,
  serializeRoomForPlayer,
  evaluateHand,
};
