import WebSocket from "ws";

const baseUrl = (process.env.OPENPOKER_URL ?? "http://localhost:8787").replace(/\/$/, "");
const wsBase = baseUrl.replace(/^http/i, "ws");
const wait = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

async function api(path, { method = "GET", token, body } = {}) {
  const response = await fetch(`${baseUrl}${path}`, {
    method,
    headers: {
      ...(token ? { Authorization: `Bearer ${token}` } : {}),
      ...(body ? { "Content-Type": "application/json" } : {}),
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

function connect(url, token, label) {
  const ws = new WebSocket(url, { headers: { Authorization: `Bearer ${token}` } });
  const inbox = [];
  ws.on("message", (data) => {
    const message = JSON.parse(data.toString());
    inbox.push(message);
    if (message.type === "state") {
      const state = message.state;
      console.log(
        `[${label}] hand=${state.handNumber} street=${state.street} phase=${state.phase} pot=${state.pot} current=${
          state.players.find((player) => player.userId === state.currentPlayerId)?.displayName ?? "-"
        }`,
      );
    } else if (message.type === "error") {
      console.log(`[${label}] error`, message);
    }
  });
  ws.on("close", (code, reason) => console.log(`[${label}] closed ${code} ${reason}`));
  return { ws, inbox };
}

const lastState = (socket) => socket.inbox.filter((message) => message.type === "state").at(-1)?.state;

const suffix = Math.floor(Math.random() * 1_000_000);
const alice = await api("/api/auth/register", {
  method: "POST",
  body: { username: `alice${suffix}`, password: "password123", displayName: "Alice" },
});
const bob = await api("/api/auth/register", {
  method: "POST",
  body: { username: `bob${suffix}`, password: "password123", displayName: "Bob" },
});

const { table } = await api("/api/tables", {
  method: "POST",
  token: alice.token,
  body: {
    name: "Smoke Test Table",
    smallBlind: 10,
    bigBlind: 20,
    minBuyin: 200,
    maxBuyin: 1000,
    maxPlayers: 6,
    actionTimeoutMs: 300_000,
  },
});

await api(`/api/tables/${table.id}/buy-in`, {
  method: "POST",
  token: alice.token,
  body: { amount: 500 },
});
await api(`/api/tables/${table.id}/buy-in`, {
  method: "POST",
  token: bob.token,
  body: { amount: 500 },
});
await api(`/api/tables/${table.id}/start`, { method: "POST", token: alice.token });

const url = `${wsBase}/api/tables/${table.id}/ws`;
const sockets = new Map([
  [alice.user.id, connect(url, alice.token, "alice")],
  [bob.user.id, connect(url, bob.token, "bob")],
]);
await wait(500);

let state = lastState(sockets.get(alice.user.id));
if (!state) throw new Error("Alice did not receive an initial state.");
if (state.players.find((player) => player.userId === bob.user.id)?.holeCards.length !== 0) {
  throw new Error("Bob's hole cards leaked to Alice.");
}

while (state.phase === "in_hand") {
  const actorId = state.currentPlayerId;
  if (!actorId) break;
  const actor = state.players.find((player) => player.userId === actorId);
  const toCall = Math.max(0, state.currentBet - actor.roundBet);
  const action = toCall > 0 ? { type: "call" } : { type: "check" };
  sockets.get(actorId).ws.send(JSON.stringify({ type: "action", action, requestId: crypto.randomUUID() }));
  await wait(250);
  state = lastState(sockets.get(actorId));
}

state = lastState(sockets.get(alice.user.id));
if (state.phase !== "between_hands" || state.lastResult?.reason !== "showdown") {
  throw new Error("Hand did not reach showdown.");
}

const aliceLeave = await api(`/api/tables/${table.id}/leave`, { method: "POST", token: alice.token });
const bobLeave = await api(`/api/tables/${table.id}/leave`, { method: "POST", token: bob.token });
const aliceMe = await api("/api/auth/me", { token: alice.token });
const bobMe = await api("/api/auth/me", { token: bob.token });
const totalAfter = aliceMe.wallet.balance + bobMe.wallet.balance;
if (totalAfter !== 2_000) throw new Error(`Chip conservation failed: ${totalAfter}`);
if (aliceLeave.amount + bobLeave.amount !== 1_000) throw new Error("Table stacks did not conserve chips.");

const history = await api(`/api/tables/${table.id}/history`, { token: alice.token });
if (history.hands.length !== 1) throw new Error("Hand history was not recorded.");

await api(`/api/tables/${table.id}/close`, { method: "POST", token: alice.token });
for (const socket of sockets.values()) socket.ws.close();
await wait(200);
console.log("Smoke test passed.");
