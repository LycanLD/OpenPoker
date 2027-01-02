import WebSocket from 'ws';

const baseUrl = (process.env.OPENPOKER_URL ?? 'http://localhost:8787').replace(/\/$/, '');
const wsBase = baseUrl.replace(/^http/i, 'ws');
const wait = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

async function api(path, { method = 'GET', token, body } = {}) {
  const response = await fetch(`${baseUrl}${path}`, {
    method,
    headers: {
      ...(token ? { Authorization: `Bearer ${token}` } : {}),
      ...(body ? { 'Content-Type': 'application/json' } : {}),
    },
    body: body ? JSON.stringify(body) : undefined,
  });
  const text = await response.text();
  let data;
  try {
    data = JSON.parse(text);
  } catch {
    data = text;
  }
  if (!response.ok) throw new Error(`${method} ${path} -> ${response.status} ${text}`);
  return data;
}

const suffix = Math.floor(Math.random() * 1_000_000);
const guestId = `guest_${crypto.randomUUID()}`;
const guestName = 'WebGame Guest';
const guestWs = new WebSocket(
  `${wsBase}/api/web-game/ws?guestId=${encodeURIComponent(guestId)}&guestName=${encodeURIComponent(guestName)}`
);
const guestPending = new Map();
let guestCounter = 0;
guestWs.on('message', (raw) => {
  const message = JSON.parse(raw.toString());
  if (message.event !== 'response') return;
  const resolve = guestPending.get(message.requestId);
  if (resolve) {
    guestPending.delete(message.requestId);
    resolve(message.data);
  }
});
await new Promise((resolve, reject) => {
  guestWs.on('open', resolve);
  guestWs.on('error', reject);
});
const guestRoom = await new Promise((resolve, reject) => {
  const requestId = `guest-${++guestCounter}`;
  const timer = setTimeout(() => reject(new Error('Guest room creation timed out.')), 5000);
  guestPending.set(requestId, (data) => {
    clearTimeout(timer);
    resolve(data);
  });
  guestWs.send(JSON.stringify({ event: 'create_room', requestId, data: { playerName: guestName } }));
});
const guestSeat = guestRoom.state?.seats.find((seat) => seat?.id === guestRoom.playerId);
if (!guestRoom.ok || guestSeat?.chips !== 500 || guestRoom.state.startingChips !== 500) {
  throw new Error('Guest room did not use the 500-chip starting stack.');
}
const guestLeft = await new Promise((resolve, reject) => {
  const requestId = `guest-${++guestCounter}`;
  const timer = setTimeout(() => reject(new Error('Guest room leave timed out.')), 5000);
  guestPending.set(requestId, (data) => {
    clearTimeout(timer);
    resolve(data);
  });
  guestWs.send(JSON.stringify({
    event: 'leave_room',
    requestId,
    data: { roomCode: guestRoom.roomCode, playerId: guestRoom.playerId },
  }));
});
if (!guestLeft.ok) throw new Error('Guest could not leave the room.');
guestWs.close();

const alice = await api('/api/auth/register', {
  method: 'POST',
  body: { username: `wga${suffix}`, password: 'password123', displayName: 'WebGame Alice' },
});
const profileAvatar = 'data:image/png;base64,iVBORw0KGgo=';
const updatedProfile = await api('/api/auth/profile', {
  method: 'PATCH',
  token: alice.token,
  body: {
    username: `wga${suffix}x`,
    displayName: 'WebGame Alice Updated',
    avatarUrl: profileAvatar,
  },
});
if (
  updatedProfile.user.username !== `wga${suffix}x` ||
  updatedProfile.user.displayName !== 'WebGame Alice Updated' ||
  updatedProfile.user.avatarUrl !== profileAvatar
) {
  throw new Error('Profile update did not persist account details or avatar.');
}
const refreshedSession = await api('/api/auth/session', { token: alice.token, });
if (refreshedSession.user?.displayName !== 'WebGame Alice Updated' || refreshedSession.user?.avatarUrl !== profileAvatar) {
  throw new Error('Updated profile was not returned by the session endpoint.');
}
const invalidAvatar = await fetch(`${baseUrl}/api/auth/profile`, {
  method: 'PATCH',
  headers: { Authorization: `Bearer ${alice.token}`, 'Content-Type': 'application/json' },
  body: JSON.stringify({ username: `wga${suffix}x`, displayName: 'WebGame Alice Updated', avatarUrl: 'not-an-image' }),
});
if (invalidAvatar.status !== 400) throw new Error(`Invalid avatar should be rejected with 400, got ${invalidAvatar.status}.`);

const bob = await api('/api/auth/register', {
  method: 'POST',
  body: { username: `wgb${suffix}`, password: 'password123', displayName: 'WebGame Bob' },
});

const request = await api('/api/friends/request', {
  method: 'POST',
  token: alice.token,
  body: { userId: bob.user.id },
});
if (!request.ok) throw new Error('Friend request failed.');
const bobFriends = await api('/api/friends', { token: bob.token });
if (bobFriends.incoming.length !== 1) throw new Error('Incoming friend request missing.');
await api('/api/friends/respond', {
  method: 'POST',
  token: bob.token,
  body: { requestId: bobFriends.incoming[0].id, accept: true },
});

await new Promise((resolve, reject) => {
  const ws = new WebSocket(`${wsBase}/api/web-game/ws`);
  ws.on('open', () => {
    ws.close();
    reject(new Error('Unauthenticated WebSocket unexpectedly opened.'));
  });
  ws.on('unexpected-response', (_request, response) => {
    if (response.statusCode === 401) resolve();
    else reject(new Error(`Unexpected status: ${response.statusCode}`));
  });
  ws.on('error', () => {});
});

const ws = new WebSocket(`${wsBase}/api/web-game/ws`, {
  headers: { Authorization: `Bearer ${alice.token}` },
});
const pending = new Map();
const states = [];
let counter = 0;
ws.on('message', (raw) => {
  const message = JSON.parse(raw.toString());
  if (message.event === 'game_state') states.push(message.data);
  if (message.event === 'response') {
    const resolve = pending.get(message.requestId);
    if (resolve) {
      pending.delete(message.requestId);
      resolve(message.data);
    }
  }
});
await new Promise((resolve, reject) => {
  ws.on('open', resolve);
  ws.on('error', reject);
});
function emit(event, data = {}) {
  return new Promise((resolve, reject) => {
    counter += 1;
    const requestId = `r${counter}`;
    const timer = setTimeout(() => {
      pending.delete(requestId);
      reject(new Error(`${event} timed out`));
    }, 5000);
    pending.set(requestId, (response) => {
      clearTimeout(timer);
      resolve(response);
    });
    ws.send(JSON.stringify({ event, data, requestId }));
  });
}

const created = await emit('create_room');
if (!created.ok) throw new Error(created.error);
await emit('add_bot', { roomCode: created.roomCode, playerId: created.playerId });
await emit('start_game', { roomCode: created.roomCode, playerId: created.playerId });

for (let step = 0; step < 80; step += 1) {
  await wait(150);
  const state = states.at(-1);
  if (!state) continue;
  if (state.stage === 'SHOWDOWN') break;
  if (state.currentTurnPlayerId === created.playerId) {
    const valid = state.validActions || {};
    if (valid.canCheck) {
      await emit('player_action', {
        roomCode: created.roomCode,
        playerId: created.playerId,
        action: 'check',
      });
    } else if (valid.canCall) {
      await emit('player_action', {
        roomCode: created.roomCode,
        playerId: created.playerId,
        action: 'call',
      });
    } else {
      await emit('player_action', {
        roomCode: created.roomCode,
        playerId: created.playerId,
        action: 'fold',
      });
    }
  }
}

const finalState = states.at(-1);
if (finalState?.stage !== 'SHOWDOWN') throw new Error('Hand did not reach showdown.');

await wait(600);
const stats = await api('/api/web-game/stats', { token: alice.token });
if (stats.stats.handsPlayed < 1) throw new Error('Web game stats were not recorded.');

const reconnect = await emit('reconnect_room', {
  roomCode: created.roomCode,
  playerId: created.playerId,
});
if (!reconnect.ok) throw new Error(reconnect.error || 'Reconnect failed.');

await emit('leave_room', { roomCode: created.roomCode, playerId: created.playerId });
ws.close();
await api(`/api/friends/${bob.user.id}`, { method: 'DELETE', token: alice.token });
console.log('Web game smoke test passed.');
