const test = require('node:test');
const assert = require('node:assert/strict');
const { createRoomManager } = require('../roomManager');

test('serializes and restores active rooms with account identity and hole cards', () => {
  const manager = createRoomManager({ onRoomUpdate() {} });
  const created = manager.createRoom({
    playerName: 'Alice',
    socketId: 'sock-a',
    accountId: 'acct-a',
  });
  assert.equal(created.ok, true);
  manager.addBot(created.room.code, created.player.id);
  const started = manager.startHand(created.room.code, created.player.id);
  assert.equal(started.ok, true);

  const snapshot = manager.serializeRooms();
  manager.clearAllTimers(created.room);

  const restored = createRoomManager({ onRoomUpdate() {} });
  restored.restoreRooms(snapshot);
  const room = restored.getRoom(created.room.code);
  assert.ok(room);
  assert.equal(room.game.stage, 'PRE_FLOP');
  assert.equal(room.game.handNumber, 1);
  assert.equal(room.game.seats[0].accountId, 'acct-a');
  assert.equal(room.game.seats[0].connected, false);
  assert.equal(room.game.seats[0].socketId, null);
  assert.equal(room.game.seats[0].holeCards.length, 2);

  const reconnected = restored.joinRoom({
    roomCode: created.room.code,
    playerName: 'Alice',
    playerId: created.player.id,
    socketId: 'sock-a2',
    accountId: 'acct-a',
  });
  assert.equal(reconnected.ok, true);
  assert.equal(reconnected.reconnected, true);
  assert.equal(reconnected.player.id, created.player.id);
  restored.clearAllTimers(room);
});

test('gives guests lower starting chips and rebuys with their own amount', () => {
  const manager = createRoomManager({ onRoomUpdate() {} });
  const created = manager.createRoom({
    playerName: 'Guest',
    socketId: 'sock-g',
    accountId: 'guest_test-guest',
    startingChips: 500,
  });
  assert.equal(created.ok, true);
  assert.equal(created.player.chips, 500);
  assert.equal(created.player.startingChips, 500);
  assert.equal(manager.serializeRoomForPlayer(created.room, created.player.id).startingChips, 500);

  created.player.chips = 0;
  const rebuy = manager.rebuyPlayer(created.room.code, created.player.id);
  assert.equal(rebuy.ok, true);
  assert.equal(created.player.chips, 500);
  manager.clearAllTimers(created.room);
});

test('rejects reconnecting to another account session', () => {
  const manager = createRoomManager({ onRoomUpdate() {} });
  const created = manager.createRoom({
    playerName: 'Alice',
    socketId: 'sock-a',
    accountId: 'acct-a',
  });
  manager.clearAllTimers(created.room);

  const hijack = manager.joinRoom({
    roomCode: created.room.code,
    playerName: 'Mallory',
    playerId: created.player.id,
    socketId: 'sock-m',
    accountId: 'acct-m',
  });
  assert.equal(hijack.ok, false);
  assert.match(hijack.error, /tài khoản khác/);
});
