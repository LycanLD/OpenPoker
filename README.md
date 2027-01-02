# OpenPoker backend

Play-money Texas Hold'em backend for a small group of friends. Built for Cloudflare Workers with:

- **D1** for accounts, sessions, wallets, ledger, table metadata, and buy-in/cash-out records.
- **Durable Objects** for live tables: one SQLite-backed `PokerTableDO` per table, authoritative game state, hibernatable WebSockets, and alarms for turn timeouts and next-hand scheduling.
- **`AuthDO`** for PBKDF2 password hashing and login rate limiting, keeping expensive password work off the 10 ms Workers Free request budget.
- **Pure TypeScript poker engine** for No-Limit Texas Hold'em with a tested seven-card evaluator.

Deployed endpoint target: `https://openpoker.tranlongdo2506.workers.dev`


## Browser game at `/app`

The multiplayer browser game from the `poker-web-app` branch is served at:

- `https://openpoker.tranlongdo2506.workers.dev/app/`
- `https://openpoker.tranlongdo2506.workers.dev/` redirects to `/app/`

It includes the Vietnamese-ready lobby/table UI, 30-second turn timer, bot AI, room codes, and reconnect flow. Its transport was changed from Node/Socket.IO to a native WebSocket handled by the `WebPokerDO` Durable Object:

- WebSocket endpoint: `/api/web-game/ws`
- Static client source: `web/client/`
- Legacy room/game logic: `web/server/` (`roomManager.js`, `gameEngine.js`, `potManager.js`, `botAI.js`, `deck.js`)
- Worker/DO bridge: `src/do/WebPokerDO.ts`

The web game supports account sessions and a browser-bound guest mode. The React client uses the Liquid Glass UI component kit and includes:

- Login and registration pages using the existing `/api/auth/*` cookie sessions, plus play-as-guest access
- Guest tables start with 500 chips; guest stats/history stay in the current browser and the friends UI is hidden
- Account lobby with persistent web-game stats from D1
- Settings for Vietnamese/English, sound, 4-color deck, and reduced motion
- Friends page with user search, requests, accept/decline, and removal for accounts
- Blue-toned theme, smoother page/auth transitions, and a responsive bottom tab bar
- Localized hand evaluations (including Royal Flush) and server errors
- Card deal animations from the deck, showdown flips, and reveal movement toward the table

Web-game rooms run in one Durable Object and are persisted to its SQLite storage, so active hands survive Worker redeploys and DO evictions. Sessions are scoped per account or guest ID and reconnect restores hole cards/chips. The web-game Durable Object is still non-hibernating while sockets are connected.

The REST account API and D1 wallet ledger remain available under `/api/`; web-game chips stay in-memory per table and are not linked to the D1 wallet.

Build and deploy both the web game and Worker:

```bash
npm run build:web   # installs client deps + builds to web/client/dist
npm run deploy      # builds web + runs wrangler deploy
npm run test:web    # room manager, bot AI, timer, privacy, persistence tests
npm run smoke:web   # authenticated WebSocket + friends + stats smoke test
```

## Architecture

```text
Client (web or bot)
  |  HTTPS + WebSocket
  v
Worker (src/index.ts)
  |-- D1: users, sessions, wallets, chip_ledger, tables, table_sessions
  |-- AuthDO: PBKDF2 derive/verify + login rate limiting
  `-- PokerTableDO (one per table): live state, deck, seats, stacks, pots,
        WebSocket attachments, turn alarm, hand history, cash-out outbox
```

- D1 is the authority for chips **outside** a table.
- `PokerTableDO` is the authority for stacks and pots **during** a hand.
- Buy-in transfers chips from the D1 wallet to the DO with an idempotent table session.
- Cash-out transfers chips from the DO back to the D1 wallet with a unique ledger reference.
- No D1 write happens per bet.

## Features

- Register/login with invite-code support, bearer tokens, and `HttpOnly` cookies.
- Wallet + append-only chip ledger with signup bonus, buy-in, refund, cash-out, daily claim.
- Private tables with 6-character join codes, configurable blinds, buy-in range, and 2-9 seats.
- No-Limit Hold'em with blinds, button rotation, heads-up rules, min-raise validation, short all-in reopening rules, side pots, ties, and odd-chip distribution.
- Server-authoritative state; opponents' hole cards are only sent at showdown.
- WebSocket hibernation API; turn timeouts automatically check or fold; auto-deals the next hand after a delay.
- Sit-out/sit-in, reconnect snapshots, hand history, table close, and leaderboard.
- CORS support for a separate web client.

## Local development

Requires Node.js 22+.

```bash
npm install
npx wrangler d1 migrations apply openpoker-db --local
npm run dev
```

Local endpoint: `http://localhost:8787`

```bash
npm test
npm run typecheck
npm run smoke   # against a running server; set OPENPOKER_URL for another endpoint
```

## Deploy

```bash
# One-time: create the D1 database and copy its database_id into wrangler.jsonc
npx wrangler d1 create openpoker-db

# Apply D1 migrations remotely
npm run db:migrate:remote

# Deploy the Worker (name openpoker -> openpoker.<subdomain>.workers.dev)
npm run deploy
```

The Worker name is `openpoker`, which produces the `openpoker.tranlongdo2506.workers.dev` hostname on the account's `tranlongdo2506` workers.dev subdomain.

## Environment variables

| Variable | Default | Purpose |
|---|---|---|
| `INITIAL_CHIPS` | `1000` | Chips granted once at registration |
| `SIGNUP_CODE` | empty | If non-empty, registration requires this invite code |
| `SESSION_TTL_DAYS` | `30` | Login session lifetime |
| `DEFAULT_ACTION_TIMEOUT_MS` | `30000` | Default turn clock for new tables |
| `DEFAULT_NEXT_HAND_DELAY_MS` | `5000` | Delay before the next hand |
| `DAILY_CLAIM_THRESHOLD` | `100` | Wallet balance must be below this to claim |
| `DAILY_CLAIM_AMOUNT` | `200` | Chips granted by the daily claim |
| `ALLOWED_ORIGINS` | `*` | Comma-separated CORS origins, or `*` |

Cookie-authenticated cross-origin writes require the origin to be explicitly listed in `ALLOWED_ORIGINS` (not `*`). For a separate browser client, either serve it from the same origin or use bearer tokens.

## API

All JSON endpoints return JSON. Errors use:

```json
{ "error": { "code": "ERROR_CODE", "message": "Human readable message" } }
```

Authentication can use either:

```http
Authorization: Bearer <token>
```

or the `openpoker_session` cookie set by register/login. Register and login return `token` in the body as well.

### Auth and account

| Method | Path | Notes |
|---|---|---|
| `POST` | `/api/auth/register` | `{ username, password, displayName?, inviteCode? }` |
| `POST` | `/api/auth/login` | `{ username, password }` |
| `POST` | `/api/auth/logout` | Revokes current session |
| `GET` | `/api/auth/me` | Current user + wallet |
| `GET` | `/api/account` | Same as `/api/auth/me` |
| `GET` | `/api/account/ledger?limit=50` | Chip ledger entries |
| `POST` | `/api/account/daily-claim` | Claim daily chips when eligible and not at a table |

### Tables

| Method | Path | Notes |
|---|---|---|
| `GET` | `/api/tables` | Open tables with live summaries |
| `POST` | `/api/tables` | `{ name, smallBlind, bigBlind, minBuyin, maxBuyin, maxPlayers?, actionTimeoutMs? }` |
| `GET` | `/api/tables/by-code/:code` | Look up by 6-character code |
| `GET` | `/api/tables/:id` | Table metadata + live summary |
| `POST` | `/api/tables/:id/buy-in` | `{ amount, seat? }`; debits wallet and seats player |
| `POST` | `/api/tables/:id/leave` | Cash out; only between hands |
| `POST` | `/api/tables/:id/start` | Owner starts the first hand and enables auto-next-hand |
| `POST` | `/api/tables/:id/sit-out` | `{ sittingOut: boolean }` |
| `GET` | `/api/tables/:id/history?limit=50` | Last hands from the table DO |
| `POST` | `/api/tables/:id/close` | Owner closes an empty table |
| `GET` | `/api/tables/:id/ws` | WebSocket upgrade (buy-in must be active) |
| `GET` | `/api/leaderboard` | Top wallet balances |

### Buy-in / leave behavior

- One live table session per user (`pending`, `active`, or `cashout_pending`).
- Buy-in uses an atomic D1 batch: wallet debit, ledger entry, pending session. A failed D1 constraint rolls back the batch.
- The table DO join is idempotent by session ID. If the table rejects the seat, the D1 debit is refunded.
- If the Worker cannot reach the table after the debit, the session stays `pending`; retrying buy-in with the same amount retries the same session.
- Leaving is rejected during a hand. After the hand, the DO removes the seat, writes a cash-out outbox entry, and the Worker credits D1 with a unique `cashout:<sessionId>` ledger reference.
- If D1 credit fails, retrying leave is safe and returns the same outbox amount.

## WebSocket protocol

Connect to:

```text
wss://openpoker.tranlongdo2506.workers.dev/api/tables/:id/ws
```

The Worker authenticates the request and forwards only the user ID to the table DO. The client never sends an action as another user.

### Server messages

Every state update is a personalized snapshot:

```json
{
  "type": "state",
  "serverTime": 1798800000000,
  "state": {
    "viewerId": "usr_...",
    "phase": "in_hand",
    "street": "preflop",
    "community": [],
    "pot": 30,
    "currentBet": 20,
    "currentPlayerId": "usr_...",
    "actionDeadline": 1798800030000,
    "players": [],
    "legalActions": {
      "canFold": true,
      "canCheck": false,
      "canCall": true,
      "canRaise": true,
      "toCall": 10,
      "minRaiseTo": 40,
      "maxRaiseTo": 1000
    },
    "lastResult": null
  }
}
```

Other server messages:

- `{ "type": "ack", "requestId": "..." }` after a successful action/start/sit-out/resync.
- `{ "type": "error", "code": "...", "message": "...", "requestId": "..." }` on invalid messages/actions.
- `{ "type": "pong", "serverTime": ... }` in response to ping.

Opponent hole cards are `[]` during a hand. They are revealed only for non-folded players after a showdown. Folded hands are never revealed.

### Client messages

```json
{ "type": "action", "action": { "type": "fold" }, "requestId": "optional" }
{ "type": "action", "action": { "type": "check" }, "requestId": "optional" }
{ "type": "action", "action": { "type": "call" }, "requestId": "optional" }
{ "type": "action", "action": { "type": "raise", "raiseTo": 60 }, "requestId": "optional" }
{ "type": "start", "requestId": "optional" }
{ "type": "sit_out", "sittingOut": true, "requestId": "optional" }
{ "type": "resync", "requestId": "optional" }
{ "type": "ping" }
```

`raiseTo` is the total amount the player will have in front of them for the current street, not the increment. The server validates minimum raises, all-ins, turn order, and stack limits.

## Poker rules implemented

- No-Limit Texas Hold'em, 2-9 players.
- Blinds and button rotation; heads-up button posts small blind and acts first preflop.
- Check/fold/call/bet via raise; short all-in allowed but does not reopen raising for players who already acted.
- Main pot + side pots; uncalled excess returns through the side-pot calculation.
- Best five of seven; wheel straight; standard hand rankings and kickers.
- Ties split pots; odd chips go to winners in seat order starting left of the button.
- Timeout: auto-check when facing no bet, otherwise auto-fold.
- After a hand: showdown reveals non-folded hands; next hand auto-starts after `nextHandDelayMs` if at least two eligible players remain.

Not implemented yet: tournaments, run-it-twice, straddles/antes, rabbit hunt, chat/voice, spectators, matchmaking, rake, or real-money features.

## Security notes

- Passwords use PBKDF2-HMAC-SHA256 (100,000 iterations, the Workers Web Crypto maximum) inside `AuthDO`; D1 stores only the derived hash and salt.
- Session tokens are 32 random bytes; D1 stores only their SHA-256 hash.
- Cookies are `HttpOnly`, `SameSite=Lax`, and `Secure` on HTTPS.
- Cookie-authenticated writes reject untrusted `Origin` headers.
- Table actions are server-authoritative and serialized by the per-table Durable Object.
- Deck shuffling uses `crypto.getRandomValues` with rejection sampling.
- D1 ledger references are unique; buy-ins, refunds, and cash-outs are idempotent.
- This is play-money only. Do not add cash-out, purchases, or real-world prizes.
