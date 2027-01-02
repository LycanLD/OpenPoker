const { createDeck, shuffleDeck, dealCards, secureRandom } = require('../deck');
const { createPlayer } = require('../gameEngine');

const MAX_SEATS = 4;
const STARTING_CHIPS = 1000;
const ANTE_AMOUNT = 20;
const STAGES = { WAITING: 'WAITING', PLAYING: 'PLAYING', SHOWDOWN: 'SHOWDOWN' };

const RANK_ORDER = {
  3: 0,
  4: 1,
  5: 2,
  6: 3,
  7: 4,
  8: 5,
  9: 6,
  T: 7,
  J: 8,
  Q: 9,
  K: 10,
  A: 11,
  2: 12,
};
const SUIT_ORDER = { s: 0, c: 1, d: 2, h: 3 };
const HEART_TWO = '2h';

function createGameState(options = {}) {
  return {
    gameType: 'tienlen',
    maxSeats: MAX_SEATS,
    seats: Array(MAX_SEATS).fill(null),
    stage: STAGES.WAITING,
    handNumber: 0,
    smallBlind: options.smallBlind || 10,
    bigBlind: options.bigBlind || 20,
    startingChips: options.startingChips || STARTING_CHIPS,
    anteAmount: options.anteAmount || ANTE_AMOUNT,
    deck: [],
    pot: 0,
    currentTurnSeatIndex: null,
    tablePlay: null,
    lastPlayPlayerId: null,
    passedSeatIndices: [],
    finishOrder: [],
    previousWinnerId: null,
    mustPlay3S: false,
    showdownResult: null,
  };
}

function getSeatedPlayers(game) {
  return game.seats.filter(Boolean);
}

function findNextSeat(seats, fromIndex, predicate) {
  for (let step = 1; step <= seats.length; step += 1) {
    const idx = (fromIndex + step) % seats.length;
    const player = seats[idx];
    if (player && predicate(player, idx)) return idx;
  }
  return null;
}

function findSeat(seats, fromIndex, predicate, includeStart = false) {
  const start = includeStart ? 0 : 1;
  for (let step = start; step < start + seats.length; step += 1) {
    const idx = (fromIndex + step) % seats.length;
    const player = seats[idx];
    if (player && predicate(player, idx)) return idx;
  }
  return null;
}

function cardRankOrder(card) {
  return RANK_ORDER[card[0]];
}

function cardScore(card) {
  return cardRankOrder(card) * 4 + SUIT_ORDER[card[1]];
}

function sortCards(cards) {
  return [...cards].sort((a, b) => cardScore(a) - cardScore(b));
}

function comboLabel(type) {
  switch (type) {
    case 'single':
      return 'Lẻ';
    case 'pair':
      return 'Đôi';
    case 'triple':
      return 'Sám';
    case 'four':
      return 'Tứ quý';
    case 'straight':
      return 'Sảnh';
    case 'pairs':
      return 'Đôi thông';
    default:
      return '';
  }
}

function analyzeCombo(input) {
  if (!Array.isArray(input) || input.length === 0) return null;
  const cards = [...input];
  if (new Set(cards).size !== cards.length) return null;
  for (const card of cards) {
    if (typeof card !== 'string' || card.length !== 2) return null;
    if (!(card[0] in RANK_ORDER) || !(card[1] in SUIT_ORDER)) return null;
  }
  const n = cards.length;
  const ranks = cards.map(cardRankOrder).sort((a, b) => a - b);
  const counts = new Map();
  for (const rank of ranks) counts.set(rank, (counts.get(rank) || 0) + 1);
  const uniqueRanks = [...counts.keys()].sort((a, b) => a - b);
  const maxScore = Math.max(...cards.map(cardScore));
  const rankOrderHigh = uniqueRanks[uniqueRanks.length - 1];

  if (n === 1) {
    return { type: 'single', label: comboLabel('single'), size: 1, cards: sortCards(cards), highScore: maxScore, rankOrderHigh };
  }
  if (n === 2 && uniqueRanks.length === 1) {
    return { type: 'pair', label: comboLabel('pair'), size: 2, cards: sortCards(cards), highScore: maxScore, rankOrderHigh };
  }
  if (n === 3 && uniqueRanks.length === 1) {
    return { type: 'triple', label: comboLabel('triple'), size: 3, cards: sortCards(cards), highScore: maxScore, rankOrderHigh };
  }
  if (n === 4 && uniqueRanks.length === 1) {
    return { type: 'four', label: comboLabel('four'), size: 4, cards: sortCards(cards), highScore: maxScore, rankOrderHigh };
  }
  if (n >= 3 && uniqueRanks.length === n && rankOrderHigh < 12 && uniqueRanks[n - 1] - uniqueRanks[0] === n - 1) {
    return { type: 'straight', label: comboLabel('straight'), size: n, cards: sortCards(cards), highScore: maxScore, rankOrderHigh };
  }
  if (
    n >= 6 &&
    n % 2 === 0 &&
    uniqueRanks.length === n / 2 &&
    uniqueRanks.every((rank) => counts.get(rank) === 2) &&
    rankOrderHigh < 12 &&
    uniqueRanks[uniqueRanks.length - 1] - uniqueRanks[0] === uniqueRanks.length - 1
  ) {
    return {
      type: 'pairs',
      label: comboLabel('pairs'),
      size: n,
      pairs: uniqueRanks.length,
      cards: sortCards(cards),
      highScore: maxScore,
      rankOrderHigh,
    };
  }
  return null;
}

function canBeat(combo, target) {
  if (!combo) return false;
  if (!target) return true;
  if (combo.type === target.type && combo.size === target.size && combo.highScore > target.highScore) {
    return true;
  }
  if (target.type === 'single' && target.rankOrderHigh === 12) {
    if (combo.type === 'four') return true;
    if (combo.type === 'pairs' && combo.pairs >= 3) return true;
  }
  if (target.type === 'pair' && target.rankOrderHigh === 12) {
    if (combo.type === 'four') return true;
    if (combo.type === 'pairs' && combo.pairs >= 4) return true;
  }
  if (target.type === 'four') {
    if (combo.type === 'pairs' && combo.pairs >= 4) return true;
  }
  if (target.type === 'pairs' && target.pairs === 3) {
    if (combo.type === 'four') return true;
    if (combo.type === 'pairs' && combo.pairs >= 4) return true;
  }
  return false;
}

function generateCombos(hand) {
  const cards = sortCards(hand);
  const byRank = new Map();
  for (const card of cards) {
    const rank = cardRankOrder(card);
    if (!byRank.has(rank)) byRank.set(rank, []);
    byRank.get(rank).push(card);
  }
  const combos = [];
  const seen = new Set();
  const add = (list) => {
    const sorted = sortCards(list);
    const key = sorted.join('-');
    if (seen.has(key)) return;
    const combo = analyzeCombo(sorted);
    if (!combo) return;
    seen.add(key);
    combos.push({ ...combo, rawCards: sorted });
  };

  for (const card of cards) add([card]);
  for (const group of byRank.values()) {
    if (group.length >= 2) add(group.slice(0, 2));
    if (group.length >= 3) add(group.slice(0, 3));
    if (group.length >= 4) add(group.slice(0, 4));
  }

  const uniqueRanks = [...byRank.keys()].sort((a, b) => a - b).filter((rank) => rank < 12);
  let run = [];
  const flushStraights = () => {
    for (let i = 0; i < run.length; i += 1) {
      for (let j = i + 2; j < run.length; j += 1) {
        const slice = run.slice(i, j + 1);
        add(slice.map((rank) => byRank.get(rank)[0]));
      }
    }
    run = [];
  };
  for (const rank of uniqueRanks) {
    if (run.length === 0 || rank === run[run.length - 1] + 1) run.push(rank);
    else {
      flushStraights();
      run.push(rank);
    }
  }
  flushStraights();

  const pairRanks = uniqueRanks.filter((rank) => byRank.get(rank).length >= 2);
  let pairRun = [];
  const flushPairs = () => {
    for (let i = 0; i < pairRun.length; i += 1) {
      for (let j = i + 2; j < pairRun.length; j += 1) {
        const slice = pairRun.slice(i, j + 1);
        add(slice.flatMap((rank) => byRank.get(rank).slice(0, 2)));
      }
    }
    pairRun = [];
  };
  for (const rank of pairRanks) {
    if (pairRun.length === 0 || rank === pairRun[pairRun.length - 1] + 1) pairRun.push(rank);
    else {
      flushPairs();
      pairRun.push(rank);
    }
  }
  flushPairs();
  return combos;
}

function activePlayers(game) {
  return game.seats.filter((p) => p && p.inHand && !p.finished);
}

function finishHand(game) {
  const finishOrder = [...game.finishOrder];
  const remaining = activePlayers(game);
  for (const player of remaining) {
    finishOrder.push(player.id);
    player.finishRank = finishOrder.length;
    player.finished = true;
  }
  const winner = finishOrder.length > 0 ? game.seats.find((p) => p && p.id === finishOrder[0]) : null;
  const payouts = {};
  const net = {};
  if (winner) {
    winner.chips += game.pot;
    payouts[winner.id] = game.pot;
  }
  const participants = getSeatedPlayers(game).filter((p) => p.inHand);
  const results = finishOrder
    .map((playerId, index) => {
      const player = game.seats.find((p) => p && p.id === playerId);
      if (!player) return null;
      const payout = payouts[player.id] || 0;
      const playerNet = payout - player.totalContribution;
      payouts[player.id] = payout;
      net[player.id] = playerNet;
      return {
        playerId: player.id,
        name: player.name,
        seatIndex: player.seatIndex,
        rank: index + 1,
        cardsLeft: player.holeCards.length,
        payout,
        net: playerNet,
      };
    })
    .filter(Boolean);
  for (const player of participants) {
    if (!(player.id in payouts)) {
      payouts[player.id] = 0;
      net[player.id] = -player.totalContribution;
      player.lastAction = `Về ${finishOrder.indexOf(player.id) + 1}`;
    }
  }
  game.pot = 0;
  game.currentTurnSeatIndex = null;
  game.tablePlay = null;
  game.passedSeatIndices = [];
  game.stage = STAGES.SHOWDOWN;
  game.previousWinnerId = winner ? winner.id : null;
  game.finishOrder = finishOrder;
  game.showdownResult = {
    isShowdownRevealed: true,
    payouts,
    net,
    winners: winner ? [winner.id] : [],
    finishOrder,
    results,
  };
  return game.showdownResult;
}

function advanceTurn(game, fromSeatIndex) {
  const active = activePlayers(game);
  if (active.length <= 1) {
    finishHand(game);
    return;
  }
  const passed = new Set(game.passedSeatIndices);
  const ownerId = game.tablePlay?.playerId || null;
  const others = active.filter((p) => p.id !== ownerId);
  const trickOver = ownerId !== null && others.length > 0 && others.every((p) => passed.has(p.seatIndex));
  if (trickOver || ownerId === null) {
    const winnerId = ownerId || game.lastPlayPlayerId;
    const winner = winnerId ? game.seats.find((p) => p && p.id === winnerId) : null;
    game.tablePlay = null;
    game.passedSeatIndices = [];
    game.lastPlayPlayerId = null;
    if (winner && winner.inHand && !winner.finished) {
      game.currentTurnSeatIndex = winner.seatIndex;
    } else {
      const anchor = winner ? winner.seatIndex : fromSeatIndex;
      const next = findSeat(game.seats, anchor, (p) => p.inHand && !p.finished);
      if (next === null) finishHand(game);
      else game.currentTurnSeatIndex = next;
    }
    return;
  }
  const next = findNextSeat(
    game.seats,
    fromSeatIndex,
    (p, idx) => p.inHand && !p.finished && !passed.has(idx) && p.id !== ownerId
  );
  if (next === null) {
    // All remaining active players besides the current owner have passed.
    game.tablePlay = null;
    game.passedSeatIndices = [];
    game.lastPlayPlayerId = null;
    const winner = ownerId ? game.seats.find((p) => p && p.id === ownerId) : null;
    if (winner && winner.inHand && !winner.finished) {
      game.currentTurnSeatIndex = winner.seatIndex;
    } else {
      const anchor = winner ? winner.seatIndex : fromSeatIndex;
      const nextLeader = findSeat(game.seats, anchor, (p) => p.inHand && !p.finished);
      if (nextLeader === null) finishHand(game);
      else game.currentTurnSeatIndex = nextLeader;
    }
  } else {
    game.currentTurnSeatIndex = next;
  }
}

function startNewHand(game, rng = secureRandom) {
  const eligible = getSeatedPlayers(game).filter((p) => p.chips > 0);
  if (eligible.length < 2) {
    return { ok: false, error: 'Cần ít nhất 2 người chơi có chip để bắt đầu ván mới.' };
  }
  if (eligible.length > MAX_SEATS) {
    return { ok: false, error: 'Tiến Lên tối đa 4 người chơi.' };
  }

  game.handNumber += 1;
  game.deck = shuffleDeck(createDeck(), rng);
  game.pot = 0;
  game.tablePlay = null;
  game.lastPlayPlayerId = null;
  game.passedSeatIndices = [];
  game.finishOrder = [];
  game.showdownResult = null;
  game.currentTurnSeatIndex = null;
  game.mustPlay3S = false;

  for (const p of game.seats) {
    if (!p) continue;
    p.holeCards = [];
    p.currentBet = 0;
    p.totalContribution = 0;
    p.folded = false;
    p.allIn = false;
    p.lastAction = null;
    p.finished = false;
    p.finishRank = null;
    p.inHand = p.chips > 0;
  }

  for (const p of game.seats) {
    if (!p || !p.inHand) continue;
    const ante = Math.min(p.chips, game.anteAmount);
    p.chips -= ante;
    p.currentBet = ante;
    p.totalContribution = ante;
    game.pot += ante;
    p.lastAction = `Góp ${ante}`;
  }

  for (const p of game.seats) {
    if (!p || !p.inHand) continue;
    p.holeCards = sortCards(dealCards(game.deck, 13));
  }

  let leader = null;
  let mustPlay3S = false;
  if (game.handNumber === 1) {
    leader = game.seats.find((p) => p && p.inHand && p.holeCards.includes('3s')) || null;
    if (leader) mustPlay3S = true;
  } else if (game.previousWinnerId) {
    const previous = game.seats.find((p) => p && p.id === game.previousWinnerId && p.inHand);
    if (previous) leader = previous;
  }
  if (!leader) {
    let lowest = null;
    for (const p of game.seats) {
      if (!p || !p.inHand || p.holeCards.length === 0) continue;
      const minCard = p.holeCards.reduce((best, card) => (!best || cardScore(card) < cardScore(best) ? card : best), null);
      if (!lowest || cardScore(minCard) < cardScore(lowest.card)) {
        lowest = { player: p, card: minCard };
      }
    }
    leader = lowest ? lowest.player : game.seats.find((p) => p && p.inHand) || null;
  }
  if (!leader) return { ok: false, error: 'Không tìm thấy người đi trước.' };

  game.mustPlay3S = mustPlay3S;
  game.currentTurnSeatIndex = leader.seatIndex;
  game.stage = STAGES.PLAYING;
  leader.lastAction = 'Đi trước';
  return { ok: true };
}

function getValidActions(game, playerId) {
  if (game.stage !== STAGES.PLAYING || game.currentTurnSeatIndex === null) return null;
  const player = game.seats[game.currentTurnSeatIndex];
  if (!player || player.id !== playerId || !player.inHand || player.finished) return null;
  return {
    type: 'tienlen',
    isYourTurn: true,
    canPass: Boolean(game.tablePlay && game.tablePlay.playerId !== playerId),
    mustPlay3S: Boolean(game.mustPlay3S && player.holeCards.includes('3s')),
    tablePlay: game.tablePlay
      ? { playerId: game.tablePlay.playerId, cards: [...game.tablePlay.cards], label: game.tablePlay.combo.label }
      : null,
  };
}

function applyAction(game, playerId, action, amount = 0, extra = {}) {
  const valid = getValidActions(game, playerId);
  if (!valid) return { ok: false, error: 'Không phải lượt hành động của bạn.' };
  const player = game.seats[game.currentTurnSeatIndex];
  const normalized = String(action || '').toLowerCase();

  if (normalized === 'pass' || normalized === 'skip' || normalized === 'bo') {
    if (!valid.canPass) return { ok: false, error: 'Bạn đang mở vòng, phải đánh bài.' };
    if (!game.passedSeatIndices.includes(player.seatIndex)) {
      game.passedSeatIndices.push(player.seatIndex);
    }
    player.lastAction = 'Bỏ lượt';
    advanceTurn(game, player.seatIndex);
    return { ok: true };
  }

  if (normalized === 'play' || normalized === 'danh') {
    const cards = Array.isArray(extra.cards) ? extra.cards : [];
    if (cards.length === 0) return { ok: false, error: 'Hãy chọn bài để đánh.' };
    if (new Set(cards).size !== cards.length) return { ok: false, error: 'Bài chọn bị trùng.' };
    const handSet = new Set(player.holeCards);
    if (!cards.every((card) => handSet.has(card))) return { ok: false, error: 'Bạn không có các lá bài này.' };
    const combo = analyzeCombo(cards);
    if (!combo) return { ok: false, error: 'Bộ bài không hợp lệ.' };
    if (valid.mustPlay3S && !cards.includes('3s')) {
      return { ok: false, error: 'Nước đầu tiên phải đánh có 3 bích.' };
    }
    if (game.tablePlay && !canBeat(combo, game.tablePlay.combo)) {
      return { ok: false, error: 'Bộ bài không đè được bài trên bàn.' };
    }
    const chosen = new Set(cards);
    player.holeCards = player.holeCards.filter((card) => !chosen.has(card));
    player.lastAction = combo.label;
    game.tablePlay = { playerId: player.id, cards: sortCards(cards), combo };
    game.lastPlayPlayerId = player.id;
    game.mustPlay3S = false;

    if (player.holeCards.length === 0) {
      player.finished = true;
      player.finishRank = game.finishOrder.length + 1;
      game.finishOrder.push(player.id);
      player.lastAction = `Về ${player.finishRank}`;
      if (activePlayers(game).length <= 1) {
        finishHand(game);
      } else {
        advanceTurn(game, player.seatIndex);
      }
      return { ok: true };
    }
    advanceTurn(game, player.seatIndex);
    return { ok: true };
  }

  return { ok: false, error: `Hành động không hợp lệ: ${action}` };
}

function decideBotAction(game, botId) {
  const valid = getValidActions(game, botId);
  if (!valid) return null;
  const player = game.seats[game.currentTurnSeatIndex];
  const combos = generateCombos(player.holeCards);
  if (game.tablePlay) {
    const beats = combos.filter((combo) => canBeat(combo, game.tablePlay.combo));
    if (beats.length === 0) return { action: 'pass' };
    beats.sort((a, b) => a.highScore - b.highScore || a.size - b.size);
    const pick = beats[0];
    return { action: 'play', cards: pick.rawCards };
  }
  let candidates = combos;
  if (valid.mustPlay3S) {
    candidates = combos.filter((combo) => combo.rawCards.includes('3s'));
  }
  if (candidates.length === 0) return { action: 'pass' };
  candidates.sort((a, b) => b.size - a.size || a.highScore - b.highScore);
  const pick = candidates[0];
  return { action: 'play', cards: pick.rawCards };
}

function getTimeoutAction(game, playerId) {
  return decideBotAction(game, playerId) || { action: 'pass' };
}

function removePlayer(game, player) {
  if (!player) return;
  if (game.stage !== STAGES.PLAYING) {
    player.inHand = false;
    return;
  }
  const wasTurn = game.currentTurnSeatIndex === player.seatIndex;
  player.inHand = false;
  player.folded = true;
  player.finished = true;
  player.holeCards = [];
  game.passedSeatIndices = game.passedSeatIndices.filter((idx) => idx !== player.seatIndex);
  if (activePlayers(game).length <= 1) {
    finishHand(game);
    return;
  }
  if (game.tablePlay && game.tablePlay.playerId === player.id) {
    game.tablePlay = null;
    game.passedSeatIndices = [];
    game.lastPlayPlayerId = null;
  }
  if (wasTurn) advanceTurn(game, player.seatIndex);
}

function serializeRoomForPlayer(room, recipientPlayerId) {
  const game = room.game;
  const revealAll = game.stage === STAGES.SHOWDOWN;
  const resultsById = new Map((game.showdownResult?.results || []).map((item) => [item.playerId, item]));
  const seats = game.seats.map((p) => {
    if (!p) return null;
    const isSelf = p.id === recipientPlayerId;
    const showCards = isSelf || revealAll;
    const finishRank = game.finishOrder.indexOf(p.id) + 1 || null;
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
      holeCards: showCards ? sortCards(p.holeCards) : null,
      finished: Boolean(p.finished),
      finishRank,
      isHost: p.id === room.hostId,
      isWinner: p.id === game.previousWinnerId && game.stage === STAGES.SHOWDOWN,
      result: result || null,
    };
  });
  const activeTurnPlayer = game.currentTurnSeatIndex !== null ? game.seats[game.currentTurnSeatIndex] : null;
  return {
    roomCode: room.code,
    gameType: 'tienlen',
    hostId: room.hostId,
    myPlayerId: recipientPlayerId,
    stage: game.stage,
    handNumber: game.handNumber,
    smallBlind: game.smallBlind,
    bigBlind: game.bigBlind,
    startingChips: game.startingChips,
    anteAmount: game.anteAmount,
    pot: game.pot,
    currentTurnSeatIndex: game.currentTurnSeatIndex,
    currentTurnPlayerId: activeTurnPlayer ? activeTurnPlayer.id : null,
    tablePlay: game.tablePlay
      ? {
          playerId: game.tablePlay.playerId,
          cards: [...game.tablePlay.cards],
          label: game.tablePlay.combo.label,
        }
      : null,
    passedSeatIndices: [...game.passedSeatIndices],
    finishOrder: [...game.finishOrder],
    mustPlay3S: Boolean(game.mustPlay3S),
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
  analyzeCombo,
  canBeat,
  cardScore,
  generateCombos,
};
