const test = require('node:test');
const assert = require('node:assert/strict');
const { createRoomManager } = require('../roomManager');
const { STAGES } = require('../gameEngine');

test('serializeRoomForPlayer NEVER exposes opponent holeCards during active hand or fold-win', () => {
  const rm = createRoomManager({ turnDurationMs: 5000, nextHandDelayMs: 0 });
  const created = rm.createRoom({ playerName: 'Alice', socketId: 'sock_a' });
  const joined = rm.joinRoom({
    roomCode: created.room.code,
    playerName: 'Bob',
    socketId: 'sock_b',
  });

  rm.startHand(created.room.code, created.player.id);

  const stateForAlice = rm.serializeRoomForPlayer(created.room, created.player.id);
  const stateForBob = rm.serializeRoomForPlayer(created.room, joined.player.id);

  const aliceSeatInAliceView = stateForAlice.seats.find((s) => s && s.id === created.player.id);
  const bobSeatInAliceView = stateForAlice.seats.find((s) => s && s.id === joined.player.id);

  assert.equal(aliceSeatInAliceView.holeCards.length, 2);
  assert.equal(bobSeatInAliceView.holeCards, null);
  assert.equal(bobSeatInAliceView.hasCards, true);

  const aliceSeatInBobView = stateForBob.seats.find((s) => s && s.id === created.player.id);
  const bobSeatInBobView = stateForBob.seats.find((s) => s && s.id === joined.player.id);

  assert.equal(bobSeatInBobView.holeCards.length, 2);
  assert.equal(aliceSeatInBobView.holeCards, null);
  assert.equal(stateForAlice.deck, undefined);

  // If active player folds, opponent's cards MUST STILL remain hidden (not a real showdown)
  const turnPlayerId = stateForAlice.currentTurnPlayerId;
  rm.handlePlayerAction(created.room.code, turnPlayerId, 'fold');

  const afterFoldForAlice = rm.serializeRoomForPlayer(created.room, created.player.id);
  const bobAfterFold = afterFoldForAlice.seats.find((s) => s && s.id === joined.player.id);
  assert.equal(afterFoldForAlice.stage, STAGES.SHOWDOWN);
  assert.equal(bobAfterFold.holeCards, null);

  rm.deleteRoom(created.room.code);
});

test('Turn Timer auto-folds when facing a bet and clears timeout on early action or room deletion', async () => {
  const rm = createRoomManager({ turnDurationMs: 120, nextHandDelayMs: 0 });
  const created = rm.createRoom({ playerName: 'Alice', socketId: 'sock_a' });
  const joined = rm.joinRoom({
    roomCode: created.room.code,
    playerName: 'Bob',
    socketId: 'sock_b',
  });

  rm.startHand(created.room.code, created.player.id);
  assert.ok(created.room.turnDeadline > Date.now());
  assert.ok(created.room.timers.turnTimer !== null);

  // In Heads-Up pre-flop, Alice (Dealer/SB) faces 10 to call -> timeout should auto-fold!
  await new Promise((r) => setTimeout(r, 200));

  assert.equal(created.room.game.stage, STAGES.SHOWDOWN);
  assert.equal(created.room.timers.turnTimer, null);
  assert.equal(created.room.turnDeadline, null);

  // Start second hand: now Bob is Dealer/SB, calls 10 -> Alice (BB) can Check!
  // Let Alice time out -> server must auto-Check (NOT fold) and advance to FLOP!
  rm.startHand(created.room.code, created.player.id);
  const firstTurnId = created.room.game.seats[created.room.game.currentTurnSeatIndex].id;
  rm.handlePlayerAction(created.room.code, firstTurnId, 'call');

  // Now BB can Check; wait for timeout
  await new Promise((r) => setTimeout(r, 200));
  assert.equal(created.room.game.stage, STAGES.FLOP);

  // Cleanup clears all timers without leaking
  rm.deleteRoom(created.room.code);
  assert.equal(rm.getRoomCount(), 0);
  assert.equal(created.room.timers.turnTimer, null);
});

test('Reconnect restores player to exact same seat and hole cards', () => {
  const rm = createRoomManager({ turnDurationMs: 10000, nextHandDelayMs: 0 });
  const created = rm.createRoom({ playerName: 'Alice', socketId: 'sock_a1' });
  rm.addBot(created.room.code, created.player.id);
  rm.startHand(created.room.code, created.player.id);

  const originalCards = [...created.player.holeCards];
  rm.handleDisconnect('sock_a1');
  assert.equal(created.player.connected, false);

  const reconnected = rm.joinRoom({
    roomCode: created.room.code,
    playerName: 'Alice',
    playerId: created.player.id,
    socketId: 'sock_a2',
  });

  assert.equal(reconnected.ok, true);
  assert.equal(reconnected.reconnected, true);
  assert.equal(reconnected.player.seatIndex, 0);
  assert.equal(reconnected.player.socketId, 'sock_a2');
  assert.deepEqual(reconnected.player.holeCards, originalCards);

  rm.deleteRoom(created.room.code);
});
