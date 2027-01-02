const { createDeck, shuffleDeck, dealCards, parseCard, secureRandom } = require('../deck');
const { createPlayer } = require('../gameEngine');

const MAX_SEATS = 6;
const STARTING_CHIPS = 1000;
const ANTE_AMOUNT = 20;
const STAGES = { WAITING: 'WAITING', SHOWDOWN: 'SHOWDOWN' };

const RANK_LABEL = {
  A: 13,
  K: 12,
  Q: 11,
  J: 10,
  T: 9,
  9: 8,
  8: 7,
  7: 6,
  6: 5,
  5: 4,
  4: 3,
  3: 2,
  2: 1,
};
const SUIT_LABEL = { d: 4, h: 3, s: 2, c: 1 };

function createGameState(options = {}) {
  return {
    gameType: 'bacao',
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
    showdownResult: null,
  };
}

function getSeatedPlayers(game) {
  return game.seats.filter(Boolean);
}

function cardNumberValue(rank) {
  if (rank === 'A') return 1;
  if (['T', 'J', 'Q', 'K'].includes(rank)) return 10;
  return Number(rank);
}

function cardTieScore(card) {
  const { rank, suit } = parseCard(card);
  return SUIT_LABEL[suit] * 100 + (RANK_LABEL[rank] || 0);
}

function evaluateHand(cards = []) {
  const parsed = cards.map((card) => parseCard(card));
  const ranks = parsed.map((item) => item.rank);
  const total = cards.reduce((sum, card) => sum + cardNumberValue(parseCard(card).rank), 0);
  const points = total % 10;
  const counts = new Map();
  for (const rank of ranks) counts.set(rank, (counts.get(rank) || 0) + 1);

  let kind = 'normal';
  let kindRank = 1;
  let label = `${points} nút`;

  const sapEntry = [...counts.entries()].find(([, count]) => count === 3);
  if (sapEntry) {
    kind = 'sap';
    kindRank = 3;
    label = `Sáp ${sapEntry[0]}`;
  } else if (ranks.every((rank) => ['J', 'Q', 'K'].includes(rank))) {
    kind = 'batay';
    kindRank = 2;
    label = 'Ba tây';
  }

  const highestTie = Math.max(...cards.map(cardTieScore), 0);
  const sapRank = sapEntry ? RANK_LABEL[sapEntry[0]] || 0 : 0;
  return {
    cards: [...cards],
    points,
    kind,
    kindRank,
    label,
    sapRank,
    higherTie: highestTie,
  };
}

function compareHands(a, b) {
  if (a.kindRank !== b.kindRank) return a.kindRank > b.kindRank ? 1 : -1;
  if (a.kind === 'sap' && a.sapRank !== b.sapRank) return a.sapRank > b.sapRank ? 1 : -1;
  if (a.kind === 'normal' && a.points !== b.points) return a.points > b.points ? 1 : -1;
  if (a.higherTie !== b.higherTie) return a.higherTie > b.higherTie ? 1 : -1;
  return 0;
}

function resolveShowdown(game) {
  const players = getSeatedPlayers(game).filter((p) => p.inHand);
  const evaluated = players.map((player) => ({
    player,
    hand: evaluateHand(player.holeCards),
  }));
  let best = null;
  for (const item of evaluated) {
    if (!best || compareHands(item.hand, best.hand) > 0) best = item;
  }
  const winners = best
    ? evaluated.filter((item) => compareHands(item.hand, best.hand) === 0)
    : [];
  const share = winners.length > 0 ? Math.floor(game.pot / winners.length) : 0;
  let remainder = winners.length > 0 ? game.pot - share * winners.length : 0;
  const payouts = {};
  const net = {};
  const winnerIds = [];
  const results = [];

  for (const item of evaluated) {
    const { player, hand } = item;
    const isWinner = winners.some((winner) => winner.player.id === player.id);
    let payout = 0;
    if (isWinner) {
      payout = share;
      if (remainder > 0) {
        payout += 1;
        remainder -= 1;
      }
      winnerIds.push(player.id);
      player.chips += payout;
      player.lastAction = `Thắng +${Math.max(0, payout - player.totalContribution)}`;
    } else {
      player.lastAction = `-${player.totalContribution}`;
    }
    payouts[player.id] = payout;
    net[player.id] = payout - player.totalContribution;
    results.push({
      playerId: player.id,
      name: player.name,
      seatIndex: player.seatIndex,
      isWinner,
      cards: [...player.holeCards],
      points: hand.points,
      label: hand.label,
      kind: hand.kind,
      net: payout - player.totalContribution,
      payout,
    });
  }

  game.pot = 0;
  game.stage = STAGES.SHOWDOWN;
  game.currentTurnSeatIndex = null;
  game.showdownResult = {
    isShowdownRevealed: true,
    payouts,
    net,
    winners: winnerIds,
    results,
  };
  return game.showdownResult;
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
  game.currentTurnSeatIndex = null;

  for (const p of game.seats) {
    if (!p) continue;
    p.holeCards = [];
    p.currentBet = 0;
    p.totalContribution = 0;
    p.folded = false;
    p.allIn = false;
    p.lastAction = null;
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
    p.holeCards = dealCards(game.deck, 3);
  }

  resolveShowdown(game);
  return { ok: true };
}

function getValidActions() {
  return null;
}

function applyAction() {
  return { ok: false, error: 'Bài cào không có lượt hành động.' };
}

function decideBotAction() {
  return null;
}

function getTimeoutAction() {
  return null;
}

function removePlayer(game, player) {
  if (!player) return;
  player.inHand = false;
}

function serializeRoomForPlayer(room, recipientPlayerId) {
  const game = room.game;
  const revealAll = game.stage === STAGES.SHOWDOWN;
  const resultsById = new Map((game.showdownResult?.results || []).map((item) => [item.playerId, item]));
  const seats = game.seats.map((p) => {
    if (!p) return null;
    const isSelf = p.id === recipientPlayerId;
    const showCards = revealAll || isSelf;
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
      handValue: result ? result.points : null,
      handLabel: result ? result.label : null,
      handKind: result ? result.kind : null,
      isHost: p.id === room.hostId,
      isWinner: Boolean(result && result.isWinner),
      result: result || null,
    };
  });
  return {
    roomCode: room.code,
    gameType: 'bacao',
    hostId: room.hostId,
    myPlayerId: recipientPlayerId,
    stage: game.stage,
    handNumber: game.handNumber,
    smallBlind: game.smallBlind,
    bigBlind: game.bigBlind,
    startingChips: game.startingChips,
    anteAmount: game.anteAmount,
    pot: game.pot,
    currentTurnSeatIndex: null,
    currentTurnPlayerId: null,
    seats,
    validActions: null,
    showdownResult: game.showdownResult,
    turnDeadline: null,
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
