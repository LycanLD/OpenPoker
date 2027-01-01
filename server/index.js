const path = require('path');
const fs = require('fs');
const http = require('http');
const express = require('express');
const cors = require('cors');
const { Server } = require('socket.io');
const { createRoomManager } = require('./roomManager');

const PORT = process.env.PORT || 3001;
const app = express();
const server = http.createServer(app);

const io = new Server(server, {
  cors: {
    origin: '*',
    methods: ['GET', 'POST'],
  },
  pingInterval: 15000,
  pingTimeout: 20000,
});

app.use(cors());
app.use(express.json());

// Broadcast personalized, secure state individually to each player's socket.id
const roomManager = createRoomManager({
  onRoomUpdate(room) {
    for (const player of room.game.seats) {
      if (!player || player.isBot || !player.socketId || !player.connected) {
        continue;
      }
      const personalState = roomManager.serializeRoomForPlayer(room, player.id);
      io.to(player.socketId).emit('game_state', personalState);
    }
  },
});

app.get('/api/health', (_req, res) => {
  res.json({
    ok: true,
    activeRooms: roomManager.getRoomCount(),
    uptimeSec: Math.floor(process.uptime()),
  });
});

// Socket.IO events
io.on('connection', (socket) => {
  socket.on('create_room', ({ playerName } = {}, callback) => {
    const res = roomManager.createRoom({ playerName, socketId: socket.id });
    if (!res.ok) {
      if (typeof callback === 'function') callback({ ok: false, error: res.error });
      return;
    }

    socket.join(res.room.code);
    const personalState = roomManager.serializeRoomForPlayer(res.room, res.player.id);
    if (typeof callback === 'function') {
      callback({
        ok: true,
        roomCode: res.room.code,
        playerId: res.player.id,
        state: personalState,
      });
    }
  });

  socket.on('join_room', ({ roomCode, playerName, playerId } = {}, callback) => {
    const res = roomManager.joinRoom({
      roomCode,
      playerName,
      playerId,
      socketId: socket.id,
    });
    if (!res.ok) {
      if (typeof callback === 'function') callback({ ok: false, error: res.error });
      return;
    }

    socket.join(res.room.code);
    const personalState = roomManager.serializeRoomForPlayer(res.room, res.player.id);
    if (typeof callback === 'function') {
      callback({
        ok: true,
        roomCode: res.room.code,
        playerId: res.player.id,
        reconnected: Boolean(res.reconnected),
        state: personalState,
      });
    }
  });

  socket.on('reconnect_room', ({ roomCode, playerId, playerName } = {}, callback) => {
    const res = roomManager.joinRoom({
      roomCode,
      playerName,
      playerId,
      socketId: socket.id,
    });
    if (!res.ok || !res.reconnected) {
      // Do not create a new seat on silent reconnect failure if player wasn't in room
      if (res.ok && !res.reconnected) {
        roomManager.leaveRoom(res.room.code, res.player.id);
      }
      if (typeof callback === 'function') {
        callback({ ok: false, error: res.error || 'Phiên chơi cũ không còn tồn tại.' });
      }
      return;
    }

    socket.join(res.room.code);
    const personalState = roomManager.serializeRoomForPlayer(res.room, res.player.id);
    if (typeof callback === 'function') {
      callback({
        ok: true,
        roomCode: res.room.code,
        playerId: res.player.id,
        state: personalState,
      });
    }
  });

  socket.on('add_bot', ({ roomCode, playerId } = {}, callback) => {
    const res = roomManager.addBot(roomCode, playerId);
    if (typeof callback === 'function') {
      callback({ ok: res.ok, error: res.error });
    }
  });

  socket.on('remove_bot', ({ roomCode, playerId, botId } = {}, callback) => {
    const res = roomManager.removeBot(roomCode, playerId, botId);
    if (typeof callback === 'function') {
      callback({ ok: res.ok, error: res.error });
    }
  });

  socket.on('start_game', ({ roomCode, playerId } = {}, callback) => {
    const res = roomManager.startHand(roomCode, playerId);
    if (typeof callback === 'function') {
      callback({ ok: res.ok, error: res.error });
    }
  });

  socket.on('rebuy', ({ roomCode, playerId } = {}, callback) => {
    const res = roomManager.rebuyPlayer(roomCode, playerId);
    if (typeof callback === 'function') {
      callback({ ok: res.ok, error: res.error });
    }
  });

  socket.on('player_action', ({ roomCode, playerId, action, amount } = {}, callback) => {
    const res = roomManager.handlePlayerAction(roomCode, playerId, action, amount);
    if (typeof callback === 'function') {
      callback({ ok: res.ok, error: res.error });
    }
  });

  socket.on('leave_room', ({ roomCode, playerId } = {}, callback) => {
    const res = roomManager.leaveRoom(roomCode, playerId);
    if (roomCode) {
      socket.leave(String(roomCode).toUpperCase());
    }
    if (typeof callback === 'function') {
      callback({ ok: Boolean(res.ok) });
    }
  });

  socket.on('disconnect', () => {
    roomManager.handleDisconnect(socket.id);
  });
});

// Serve built frontend static files in production (single-port deploy for Render.com)
const clientDistPath = path.resolve(__dirname, '..', 'client', 'dist');
if (fs.existsSync(clientDistPath)) {
  app.use(express.static(clientDistPath));
  app.get('*', (req, res, next) => {
    if (req.path.startsWith('/api/') || req.path.startsWith('/socket.io/')) {
      return next();
    }
    return res.sendFile(path.join(clientDistPath, 'index.html'));
  });
}

if (require.main === module) {
  server.listen(PORT, () => {
    console.log(`Texas Hold'em Poker server running on http://localhost:${PORT}`);
  });
}

module.exports = { app, server, io, roomManager };
