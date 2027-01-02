const crypto = require('crypto');
const {
  MAX_SEATS,
  STARTING_CHIPS,
  SMALL_BLIND,
  BIG_BLIND,
  STAGES,
  createGameState,
  createPlayer,
  getSeatedPlayers,
  getPlayersWhoCanAct,
  isBettingRoundComplete,
  startNewHand,
  getValidActions,
  applyAction,
  advanceStreet,
  advanceRunoutStep,
  finishHand,
} = require('./gameEngine');
const { decideBotAction, getBotDelayMs } = require('./botAI');
const xidach = require('./games/xidach');
const bacao = require('./games/bacao');
const tienlen = require('./games/tienlen');

const GAME_ENGINES = { xidach, bacao, tienlen };
const GAME_TYPES = ['holdem', 'xidach', 'bacao', 'tienlen'];

function normalizeGameType(value) {
  const type = String(value || 'holdem').toLowerCase();
  return GAME_TYPES.includes(type) ? type : null;
}

function gameEngineFor(room) {
  if (!room || !room.gameType || room.gameType === 'holdem') return null;
  return GAME_ENGINES[room.gameType] || null;
}

const CODE_ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
const DEFAULT_TURN_DURATION_MS = 30000;
const DEFAULT_RUNOUT_DELAY_MS = 900;
const DEFAULT_NEXT_HAND_DELAY_MS = 6500;
const EMPTY_ROOM_TTL_MS = 5 * 60 * 1000; // 5 minutes

function generateId(prefix = 'p') {
  return `${prefix}_${crypto.randomBytes(6).toString('hex')}`;
}

function generateRoomCode(existingRooms) {
  for (let attempt = 0; attempt < 100; attempt += 1) {
    let code = '';
    for (let i = 0; i < 6; i += 1) {
      code += CODE_ALPHABET[crypto.randomInt(0, CODE_ALPHABET.length)];
    }
    if (!existingRooms.has(code)) {
      return code;
    }
  }
  return crypto.randomBytes(3).toString('hex').toUpperCase();
}

function createRoomManager({
  onRoomUpdate = () => {},
  onRoomsChanged = () => {},
  turnDurationMs = DEFAULT_TURN_DURATION_MS,
  runoutDelayMs = DEFAULT_RUNOUT_DELAY_MS,
  nextHandDelayMs = DEFAULT_NEXT_HAND_DELAY_MS,
  emptyRoomTtlMs = EMPTY_ROOM_TTL_MS,
} = {}) {
  const rooms = new Map();

  function clearGameTimers(room) {
    if (!room || !room.timers) return;
    if (room.timers.turnTimer) {
      clearTimeout(room.timers.turnTimer);
      room.timers.turnTimer = null;
    }
    if (room.timers.botTimer) {
      clearTimeout(room.timers.botTimer);
      room.timers.botTimer = null;
    }
    if (room.timers.runoutTimer) {
      clearTimeout(room.timers.runoutTimer);
      room.timers.runoutTimer = null;
    }
    if (room.timers.nextHandTimer) {
      clearTimeout(room.timers.nextHandTimer);
      room.timers.nextHandTimer = null;
    }
    room.turnDeadline = null;
    room.nextHandDeadline = null;
  }

  function clearAllTimers(room) {
    clearGameTimers(room);
    if (room && room.timers && room.timers.cleanupTimer) {
      clearTimeout(room.timers.cleanupTimer);
      room.timers.cleanupTimer = null;
    }
  }

  function deleteRoom(roomCode) {
    const room = rooms.get(roomCode);
    if (!room) return;
    clearAllTimers(room);
    rooms.delete(roomCode);
    onRoomsChanged();
  }

  function scheduleCleanupIfEmpty(room) {
    const connectedHumans = getSeatedPlayers(room.game).filter((p) => !p.isBot && p.connected);
    if (connectedHumans.length > 0) {
      if (room.timers.cleanupTimer) {
        clearTimeout(room.timers.cleanupTimer);
        room.timers.cleanupTimer = null;
      }
      return;
    }

    if (!room.timers.cleanupTimer) {
      room.timers.cleanupTimer = setTimeout(() => {
        deleteRoom(room.code);
      }, emptyRoomTtlMs);
    }
  }

  function findEmptySeat(game) {
    return game.seats.findIndex((s) => s === null);
  }

  function findPlayerInRoom(room, playerId) {
    return room.game.seats.find((p) => p && p.id === playerId) || null;
  }

  function findPlayerBySocket(socketId) {
    for (const room of rooms.values()) {
      const player = room.game.seats.find((p) => p && p.socketId === socketId);
      if (player) {
        return { room, player };
      }
    }
    return null;
  }

  function reassignHostIfNeeded(room) {
    const currentHost = findPlayerInRoom(room, room.hostId);
    if (currentHost && !currentHost.isBot) {
      return;
    }
    const nextHuman =
      getSeatedPlayers(room.game).find((p) => !p.isBot && p.connected) ||
      getSeatedPlayers(room.game).find((p) => !p.isBot);
    room.hostId = nextHuman ? nextHuman.id : null;
  }

  /**
   * CRITICAL SECURITY BOUNDARY:
   * Builds a per-recipient sanitized snapshot of the room.
   * Hole cards of other players are NEVER sent during active play or uncontested fold-wins.
   */
  function serializeRoomForPlayer(room, recipientPlayerId) {
    const engine = gameEngineFor(room);
    if (engine) return engine.serializeRoomForPlayer(room, recipientPlayerId);
    const game = room.game;
    const recipient = findPlayerInRoom(room, recipientPlayerId);
    const revealShowdown =
      game.stage === STAGES.SHOWDOWN &&
      Boolean(game.showdownResult && game.showdownResult.isShowdownRevealed);

    const seats = game.seats.map((p) => {
      if (!p) return null;
      const isSelf = p.id === recipientPlayerId;
      const canSeeCards = isSelf || (revealShowdown && p.inHand && !p.folded);

      return {
        id: p.id,
        name: p.name,
        isBot: p.isBot,
        seatIndex: p.seatIndex,
        chips: p.chips,
        connected: p.connected,
        currentBet: p.currentBet,
        totalContribution: p.totalContribution,
        folded: p.folded,
        allIn: p.allIn,
        inHand: p.inHand,
        lastAction: p.lastAction,
        hasCards: p.inHand && p.holeCards.length === 2,
        holeCards: canSeeCards && p.holeCards.length > 0 ? [...p.holeCards] : null,
        isHost: p.id === room.hostId,
        handEvaluation:
          revealShowdown && !p.folded && game.showdownResult?.handEvaluations?.[p.id]
            ? game.showdownResult.handEvaluations[p.id]
            : null,
      };
    });

    const validActions = getValidActions(game, recipientPlayerId);
    const activeTurnPlayer =
      game.currentTurnSeatIndex !== null ? game.seats[game.currentTurnSeatIndex] : null;

    return {
      roomCode: room.code,
      hostId: room.hostId,
      myPlayerId: recipientPlayerId,
      stage: game.stage,
      handNumber: game.handNumber,
      smallBlind: game.smallBlind,
      bigBlind: game.bigBlind,
      startingChips: recipient?.startingChips || game.startingChips,
      communityCards: [...game.communityCards],
      dealerSeatIndex: game.dealerSeatIndex,
      smallBlindSeatIndex: game.smallBlindSeatIndex,
      bigBlindSeatIndex: game.bigBlindSeatIndex,
      currentTurnSeatIndex: game.currentTurnSeatIndex,
      currentTurnPlayerId: activeTurnPlayer ? activeTurnPlayer.id : null,
      currentHighestBet: game.currentHighestBet,
      minRaise: game.minRaise,
      pot: game.pot,
      pots: game.pots.map((pot) => ({
        name: pot.name,
        amount: pot.amount,
        eligibleCount: pot.eligiblePlayerIds.length,
        isUncalled: pot.isUncalled,
      })),
      seats,
      validActions,
      showdownResult: game.showdownResult
        ? {
            isShowdownRevealed: game.showdownResult.isShowdownRevealed,
            potResults: game.showdownResult.potResults,
            payouts: game.showdownResult.payouts,
          }
        : null,
      turnDeadline: room.turnDeadline,
      turnDurationMs: room.turnDurationMs,
      nextHandDeadline: room.nextHandDeadline,
      serverTime: Date.now(),
      canStartGame: getSeatedPlayers(game).filter((p) => p.chips > 0 || p.isBot).length >= 2,
    };
  }

  function broadcast(room) {
    if (!rooms.has(room.code)) return;
    onRoomsChanged();
    onRoomUpdate(room);
  }

  function executeBotTurn(room, botId) {
    if (!rooms.has(room.code)) return;
    room.timers.botTimer = null;

    const game = room.game;
    const activePlayer =
      game.currentTurnSeatIndex !== null ? game.seats[game.currentTurnSeatIndex] : null;
    if (!activePlayer || activePlayer.id !== botId || !activePlayer.isBot) {
      return;
    }

    const engine = gameEngineFor(room);
    if (engine) {
      const decision = engine.decideBotAction(game, botId);
      if (decision) {
        handlePlayerAction(room.code, botId, decision.action, 0, { cards: decision.cards || [] });
      }
      return;
    }

    const validActions = getValidActions(game, botId);
    if (!validActions) return;

    const decision = decideBotAction({
      holeCards: activePlayer.holeCards,
      communityCards: game.communityCards,
      stage: game.stage,
      pot: game.pot,
      bigBlind: game.bigBlind,
      validActions,
    });

    handlePlayerAction(room.code, botId, decision.action, decision.amount);
  }

  function handleTurnTimeout(room, playerId) {
    if (!rooms.has(room.code)) return;
    room.timers.turnTimer = null;
    room.turnDeadline = null;

    const game = room.game;
    const activePlayer =
      game.currentTurnSeatIndex !== null ? game.seats[game.currentTurnSeatIndex] : null;
    if (!activePlayer || activePlayer.id !== playerId || activePlayer.isBot) {
      return;
    }

    const engine = gameEngineFor(room);
    if (engine) {
      const decision = engine.getTimeoutAction(game, playerId);
      if (decision) {
        handlePlayerAction(room.code, playerId, decision.action, 0, { isTimeout: true, cards: decision.cards || [] });
      }
      return;
    }

    const valid = getValidActions(game, playerId);
    if (!valid) return;

    const autoAction = valid.canCheck ? 'check' : 'fold';
    handlePlayerAction(room.code, playerId, autoAction, 0, { isTimeout: true });
  }

  function scheduleNextStep(room) {
    if (!rooms.has(room.code)) return;
    clearGameTimers(room);

    const game = room.game;
    const engine = gameEngineFor(room);
    if (engine) {
      if (game.stage === STAGES.WAITING) return;
      if (game.stage === STAGES.SHOWDOWN) {
        const humanCount = getSeatedPlayers(game).filter((p) => !p.isBot && p.connected).length;
        const readyCount = getSeatedPlayers(game).filter((p) => p.chips > 0 || p.isBot).length;
        if (humanCount > 0 && readyCount >= 2 && nextHandDelayMs > 0) {
          room.nextHandDeadline = Date.now() + nextHandDelayMs;
          room.timers.nextHandTimer = setTimeout(() => {
            if (!rooms.has(room.code)) return;
            startHand(room.code, room.hostId, { auto: true });
          }, nextHandDelayMs);
        }
        return;
      }
      if (game.currentTurnSeatIndex === null) return;
      const currentPlayer = game.seats[game.currentTurnSeatIndex];
      if (!currentPlayer) return;
      if (currentPlayer.isBot) {
        room.timers.botTimer = setTimeout(() => {
          executeBotTurn(room, currentPlayer.id);
        }, 800 + Math.floor(Math.random() * 1100));
      } else {
        room.turnDeadline = Date.now() + room.turnDurationMs;
        room.timers.turnTimer = setTimeout(() => {
          handleTurnTimeout(room, currentPlayer.id);
        }, room.turnDurationMs);
      }
      return;
    }

    if (game.stage === STAGES.WAITING) {
      return;
    }

    if (game.stage === STAGES.SHOWDOWN) {
      // Auto-start next hand after a short pause if at least 2 players are ready (bots auto-rebuy)
      const humanCount = getSeatedPlayers(game).filter((p) => !p.isBot && p.connected).length;
      const readyCount = getSeatedPlayers(game).filter((p) => p.chips > 0 || p.isBot).length;
      if (humanCount > 0 && readyCount >= 2 && nextHandDelayMs > 0) {
        room.nextHandDeadline = Date.now() + nextHandDelayMs;
        room.timers.nextHandTimer = setTimeout(() => {
          if (!rooms.has(room.code)) return;
          startHand(room.code, room.hostId, { auto: true });
        }, nextHandDelayMs);
      }
      return;
    }

    if (game.awaitingRunout) {
      room.timers.runoutTimer = setTimeout(() => {
        if (!rooms.has(room.code)) return;
        room.timers.runoutTimer = null;
        advanceRunoutStep(room.game);
        scheduleNextStep(room);
        broadcast(room);
      }, runoutDelayMs);
      return;
    }

    if (game.currentTurnSeatIndex === null) {
      return;
    }

    const currentPlayer = game.seats[game.currentTurnSeatIndex];
    if (!currentPlayer) return;

    if (currentPlayer.isBot) {
      const hasActiveHuman = game.seats.some((p) => p && !p.isBot && p.inHand && !p.folded);
      const delayMs = getBotDelayMs(hasActiveHuman);
      room.timers.botTimer = setTimeout(() => {
        executeBotTurn(room, currentPlayer.id);
      }, delayMs);
    } else {
      room.turnDeadline = Date.now() + room.turnDurationMs;
      room.timers.turnTimer = setTimeout(() => {
        handleTurnTimeout(room, currentPlayer.id);
      }, room.turnDurationMs);
    }
  }

  function createRoom({ playerName, socketId, accountId = null, startingChips = STARTING_CHIPS, gameType = 'holdem' }) {
    const cleanName = String(playerName || '').trim().slice(0, 20);
    if (!cleanName) {
      return { ok: false, error: 'Vui lòng nhập tên hiển thị.' };
    }

    const code = generateRoomCode(rooms);
    const playerId = generateId('p');
    const resolvedGameType = normalizeGameType(gameType);
    if (!resolvedGameType) {
      return { ok: false, error: 'Chế độ chơi không hợp lệ.' };
    }
    const engine = resolvedGameType === 'holdem' ? null : GAME_ENGINES[resolvedGameType];
    const game = engine
      ? engine.createGameState({ startingChips, smallBlind: SMALL_BLIND, bigBlind: BIG_BLIND })
      : createGameState({ startingChips });

    const hostPlayer = createPlayer({
      id: playerId,
      name: cleanName,
      socketId,
      accountId,
      isBot: false,
      seatIndex: 0,
      chips: startingChips,
      startingChips,
    });
    game.seats[0] = hostPlayer;

    const room = {
      code,
      gameType: resolvedGameType,
      hostId: playerId,
      game,
      botCounter: 0,
      turnDeadline: null,
      turnDurationMs,
      nextHandDeadline: null,
      timers: {
        turnTimer: null,
        botTimer: null,
        runoutTimer: null,
        nextHandTimer: null,
        cleanupTimer: null,
      },
      createdAt: Date.now(),
    };

    rooms.set(code, room);
    broadcast(room);
    return { ok: true, room, player: hostPlayer };
  }

  function joinRoom({ roomCode, playerName, socketId, playerId: existingPlayerId, accountId = null, startingChips = STARTING_CHIPS }) {
    const code = String(roomCode || '').trim().toUpperCase();
    const room = rooms.get(code);
    if (!room) {
      return { ok: false, error: `Không tìm thấy phòng "${code}".` };
    }

    // Attempt reconnect to existing seat first
    if (existingPlayerId) {
      const existing = findPlayerInRoom(room, existingPlayerId);
      if (existing && !existing.isBot) {
        if (accountId && existing.accountId && existing.accountId !== accountId) {
          return { ok: false, error: 'Phiên chơi này thuộc tài khoản khác.' };
        }
        existing.socketId = socketId;
        existing.accountId = accountId || existing.accountId || null;
        existing.connected = true;
        if (playerName && String(playerName).trim()) {
          existing.name = String(playerName).trim().slice(0, 20);
        }
        scheduleCleanupIfEmpty(room);
        broadcast(room);
        return { ok: true, room, player: existing, reconnected: true };
      }
    }

    const cleanName = String(playerName || '').trim().slice(0, 20);
    if (!cleanName) {
      return { ok: false, error: 'Vui lòng nhập tên hiển thị.' };
    }

    const emptySeat = findEmptySeat(room.game);
    if (emptySeat === -1) {
      return { ok: false, error: `Bàn chơi đã đủ ${room.game.maxSeats || 6} người.` };
    }

    const newPlayer = createPlayer({
      id: generateId('p'),
      name: cleanName,
      socketId,
      accountId,
      isBot: false,
      seatIndex: emptySeat,
      chips: startingChips,
      startingChips,
    });
    // If a hand is already in progress, sit out until next hand
    if (room.game.stage !== STAGES.WAITING && room.game.stage !== STAGES.SHOWDOWN) {
      newPlayer.inHand = false;
      newPlayer.folded = true;
      newPlayer.lastAction = 'Chờ ván mới';
    }

    room.game.seats[emptySeat] = newPlayer;
    if (!room.hostId) {
      room.hostId = newPlayer.id;
    }
    scheduleCleanupIfEmpty(room);
    broadcast(room);
    return { ok: true, room, player: newPlayer, reconnected: false };
  }

  function addBot(roomCode, requesterId) {
    const room = rooms.get(roomCode);
    if (!room) return { ok: false, error: 'Phòng không tồn tại.' };
    if (room.hostId !== requesterId) {
      return { ok: false, error: 'Chỉ chủ phòng mới có quyền thêm Bot.' };
    }

    const emptySeat = findEmptySeat(room.game);
    if (emptySeat === -1) {
      return { ok: false, error: `Bàn đã đủ ${room.game.maxSeats || 6} người chơi.` };
    }

    room.botCounter += 1;
    const bot = createPlayer({
      id: generateId('bot'),
      name: `Bot ${room.botCounter}`,
      socketId: null,
      isBot: true,
      seatIndex: emptySeat,
      chips: room.game.startingChips || STARTING_CHIPS,
      startingChips: room.game.startingChips || STARTING_CHIPS,
    });

    if (room.game.stage !== STAGES.WAITING && room.game.stage !== STAGES.SHOWDOWN) {
      bot.inHand = false;
      bot.folded = true;
      bot.lastAction = 'Chờ ván mới';
    }

    room.game.seats[emptySeat] = bot;
    broadcast(room);
    return { ok: true, room, bot };
  }

  function vacatePlayerMidHand(room, player) {
    const game = room.game;
    const engine = gameEngineFor(room);
    if (engine) {
      clearGameTimers(room);
      engine.removePlayer(game, player);
      game.seats[player.seatIndex] = null;
      scheduleNextStep(room);
      return;
    }
    const isActiveHand = game.stage !== STAGES.WAITING && game.stage !== STAGES.SHOWDOWN;

    if (!isActiveHand) {
      game.seats[player.seatIndex] = null;
      return;
    }

    const wasTurn = game.currentTurnSeatIndex === player.seatIndex;
    if (player.totalContribution > 0) {
      game.foldedOutPlayers.push({
        id: player.id,
        name: player.name,
        seatIndex: player.seatIndex,
        totalContribution: player.totalContribution,
        folded: true,
        inHand: true,
      });
    }

    if (wasTurn) {
      clearGameTimers(room);
      // Avoid double-counting contribution: zero out before applyAction or apply fold then vacate
      const savedContrib = player.totalContribution;
      game.foldedOutPlayers = game.foldedOutPlayers.filter((fp) => fp.id !== player.id);
      applyAction(game, player.id, 'fold');
      if (savedContrib > 0 && game.stage !== STAGES.SHOWDOWN) {
        game.foldedOutPlayers.push({
          id: player.id,
          name: player.name,
          seatIndex: player.seatIndex,
          totalContribution: savedContrib,
          folded: true,
          inHand: true,
        });
      }
      game.seats[player.seatIndex] = null;
      scheduleNextStep(room);
      return;
    }

    player.folded = true;
    game.seats[player.seatIndex] = null;

    const nonFolded = game.seats.filter((p) => p && p.inHand && !p.folded);
    if (nonFolded.length <= 1) {
      clearGameTimers(room);
      finishHand(game);
      scheduleNextStep(room);
      return;
    }

    if (isBettingRoundComplete(game)) {
      clearGameTimers(room);
      const canAct = getPlayersWhoCanAct(game);
      if (canAct.length <= 1) {
        if (game.stage === STAGES.RIVER) {
          finishHand(game);
        } else {
          game.currentTurnSeatIndex = null;
          game.awaitingRunout = true;
        }
      } else {
        advanceStreet(game);
      }
      scheduleNextStep(room);
    }
  }

  function removeBot(roomCode, requesterId, botId) {
    const room = rooms.get(roomCode);
    if (!room) return { ok: false, error: 'Phòng không tồn tại.' };
    if (room.hostId !== requesterId) {
      return { ok: false, error: 'Chỉ chủ phòng mới có quyền xóa Bot.' };
    }

    const bot = findPlayerInRoom(room, botId);
    if (!bot || !bot.isBot) {
      return { ok: false, error: 'Không tìm thấy Bot này.' };
    }

    vacatePlayerMidHand(room, bot);
    broadcast(room);
    return { ok: true, room };
  }

  function startHand(roomCode, requesterId, { auto = false } = {}) {
    const room = rooms.get(roomCode);
    if (!room) return { ok: false, error: 'Phòng không tồn tại.' };
    if (!auto && room.hostId !== requesterId) {
      return { ok: false, error: 'Chỉ chủ phòng mới có thể bắt đầu ván mới.' };
    }
    if (room.game.stage !== STAGES.WAITING && room.game.stage !== STAGES.SHOWDOWN) {
      return { ok: false, error: 'Ván đấu đang diễn ra.' };
    }

    // Auto-rebuy busted bots so casual games against bots keep running smoothly
    for (const p of room.game.seats) {
      if (p && p.isBot && p.chips <= 0) {
        p.chips = room.game.startingChips;
      }
    }

    clearGameTimers(room);
    const engine = gameEngineFor(room);
    const result = engine ? engine.startNewHand(room.game) : startNewHand(room.game);
    if (!result.ok) {
      broadcast(room);
      return result;
    }

    scheduleNextStep(room);
    broadcast(room);
    return { ok: true, room };
  }

  function rebuyPlayer(roomCode, playerId) {
    const room = rooms.get(roomCode);
    if (!room) return { ok: false, error: 'Phòng không tồn tại.' };

    const player = findPlayerInRoom(room, playerId);
    if (!player) return { ok: false, error: 'Không tìm thấy người chơi.' };

    if (room.game.stage !== STAGES.WAITING && room.game.stage !== STAGES.SHOWDOWN) {
      return { ok: false, error: 'Chỉ có thể nạp thêm chip giữa các ván đấu.' };
    }
    if (player.chips > 0) {
      return { ok: false, error: 'Bạn vẫn còn chip.' };
    }

    const rebuyAmount = player.startingChips || room.game.startingChips;
    player.chips = rebuyAmount;
    player.lastAction = `Nạp +${rebuyAmount}`;
    broadcast(room);
    return { ok: true, room };
  }

  function handlePlayerAction(roomCode, playerId, action, amount = 0, { isTimeout = false, cards = [] } = {}) {
    const room = rooms.get(roomCode);
    if (!room) return { ok: false, error: 'Phòng không tồn tại.' };

    const engine = gameEngineFor(room);
    if (engine) {
      const validBefore = engine.getValidActions(room.game, playerId);
      if (!validBefore) return { ok: false, error: 'Không phải lượt hành động của bạn.' };
      clearGameTimers(room);
      const result = engine.applyAction(room.game, playerId, action, amount, { cards });
      if (!result.ok) {
        scheduleNextStep(room);
        return result;
      }
      scheduleNextStep(room);
      broadcast(room);
      return { ok: true, room, result };
    }

    // Always clear active turn/bot timers immediately before applying action
    const validBefore = getValidActions(room.game, playerId);
    if (!validBefore) {
      return { ok: false, error: 'Không phải lượt hành động của bạn.' };
    }

    clearGameTimers(room);
    const result = applyAction(room.game, playerId, action, amount);
    if (!result.ok) {
      // Restore timer if invalid action was sent
      scheduleNextStep(room);
      return result;
    }

    if (isTimeout) {
      const player = findPlayerInRoom(room, playerId);
      if (player) {
        player.lastAction = action === 'check' ? 'Hết giờ · Check' : 'Hết giờ · Fold';
      }
    }

    scheduleNextStep(room);
    broadcast(room);
    return { ok: true, room, result };
  }

  function leaveRoom(roomCode, playerId) {
    const room = rooms.get(roomCode);
    if (!room) return { ok: false };

    const player = findPlayerInRoom(room, playerId);
    if (!player) return { ok: false };

    vacatePlayerMidHand(room, player);
    reassignHostIfNeeded(room);

    const remainingHumans = getSeatedPlayers(room.game).filter((p) => !p.isBot);
    if (remainingHumans.length === 0) {
      deleteRoom(room.code);
      return { ok: true, deleted: true };
    }

    scheduleCleanupIfEmpty(room);
    broadcast(room);
    return { ok: true, room, deleted: false };
  }

  function handleDisconnect(socketId) {
    const found = findPlayerBySocket(socketId);
    if (!found) return null;

    const { room, player } = found;
    player.connected = false;
    player.socketId = null;

    scheduleCleanupIfEmpty(room);
    broadcast(room);
    return { room, player };
  }

  function serializeRooms() {
    return JSON.stringify(
      [...rooms.values()].map((room) => ({
        code: room.code,
        gameType: room.gameType || 'holdem',
        hostId: room.hostId,
        game: room.game,
        botCounter: room.botCounter,
        turnDeadline: room.turnDeadline,
        turnDurationMs: room.turnDurationMs,
        nextHandDeadline: room.nextHandDeadline,
        createdAt: room.createdAt,
      }))
    );
  }

  function restoreRooms(raw) {
    if (!raw) return;
    let list;
    try {
      list = JSON.parse(raw);
    } catch {
      return;
    }
    if (!Array.isArray(list)) return;

    for (const item of list) {
      if (!item || typeof item.code !== 'string' || !item.game) continue;
      const room = {
        code: item.code,
        gameType: normalizeGameType(item.gameType) || 'holdem',
        hostId: item.hostId || null,
        game: item.game,
        botCounter: item.botCounter || 0,
        turnDeadline: item.turnDeadline || null,
        turnDurationMs: item.turnDurationMs || turnDurationMs,
        nextHandDeadline: item.nextHandDeadline || null,
        createdAt: item.createdAt || Date.now(),
        timers: {
          turnTimer: null,
          botTimer: null,
          runoutTimer: null,
          nextHandTimer: null,
          cleanupTimer: null,
        },
      };
      for (const p of room.game.seats || []) {
        if (!p || p.isBot) continue;
        p.socketId = null;
        p.connected = false;
      }
      rooms.set(room.code, room);
      if (room.game.stage !== STAGES.WAITING) {
        scheduleNextStep(room);
      }
    }
  }

  function getRoom(roomCode) {
    return rooms.get(String(roomCode || '').toUpperCase()) || null;
  }

  function getRoomCount() {
    return rooms.size;
  }

  return {
    rooms,
    createRoom,
    joinRoom,
    addBot,
    removeBot,
    startHand,
    rebuyPlayer,
    handlePlayerAction,
    leaveRoom,
    handleDisconnect,
    deleteRoom,
    getRoom,
    getRoomCount,
    serializeRoomForPlayer,
    serializeRooms,
    restoreRooms,
    clearGameTimers,
    clearAllTimers,
  };
}

module.exports = {
  createRoomManager,
  DEFAULT_TURN_DURATION_MS,
};
