# OpenPoker improvement backlog

## Implemented in this pass

- **P0:** SQLite-persisted web-game rooms; CSPRNG deck shuffle; auth-required WebSocket and account-scoped sessions; D1 friend requests/friendships; persistent web-game stats; room cap, message size limit, and per-socket rate limit; Royal Flush label in the main engine; `/app` security/cache headers; persistence/privacy tests and authenticated `smoke:web`.
- **P1 11/12/13:** Vietnamese/English language toggle; localized hand names and server errors; account login/register, persistent stats, settings, and friends UI.
- **UI:** Liquid Glass React/Tailwind v4 component kit, redesigned lobby/table/settings/friends/auth screens, card deal/flip/reveal animations, guest/login cleanup.
- **Still open:** P0 hibernation/alarms while sockets are connected (current DO persists state but uses non-hibernating `accept()` + timers). Remaining P1/P2 items below are not started.

---

Current state: the web game is live at `/app`, but it is a separate in-memory game running inside one Durable Object. The account/wallet backend and the web game do not share state yet.

## P0 — reliability and correctness

1. **Persist web-game rooms.** `WebPokerDO` keeps all rooms in memory (`roomManager.js`), so a DO eviction, crash, or Worker redeploy wipes active rooms. Options:
   - One Durable Object per room with SQLite-persisted state, or
   - Store room snapshots + timer deadlines in the current DO's SQLite and restore them in the constructor.
2. **Replace `Math.random` in `web/server/deck.js`.** `shuffleDeck` defaults to `Math.random()`, so the web game deck is not cryptographically fair. Use `crypto.getRandomValues` or `crypto.randomInt`.
3. **Use DO hibernation + alarms instead of `setTimeout`.** `WebPokerDO` calls `server.accept()` and the room manager uses `setTimeout` for turn/runout/next-hand timers. This prevents hibernation and burns duration charges while anyone is connected.
4. **Make the web game durable across deploys.** A deploy currently drops all active rooms. Persist room state and rehydrate timer deadlines.
5. **Automate the new transport tests.** Current `test:web` covers the old engine/timer logic only. Add tests for:
   - `WebPokerDO` create/join/reconnect/action/leave
   - Native WebSocket request/response protocol
   - Room eviction/restore behavior
   - Hole-card privacy over the new transport
   - Browser E2E with 2–3 clients
6. **Unify or deliberately separate account chips.** The web game starts everyone with in-memory 1000 chips and never touches D1. If chips should be the same currency as the API, add optional login and D1 buy-in/cash-out. Otherwise document clearly that `/app` is guest-only play money and `/api` is the account system.
7. **Add room/action abuse controls.** One global DO means anyone can spam `create_room`, bots, or actions. Add:
   - Max rooms / max rooms per IP
   - Max message size on `/api/web-game/ws`
   - Per-connection message/action rate limit
   - Join-attempt throttling for 6-character room codes
8. **Secure room access.** Add optional room password, invite links, or logged-in-only rooms. Six-character codes are guessable at scale.
9. **Fix the Royal Flush gap in the main backend engine.** The web game uses `pokersolver`, which reports `Straight Flush Royal Flush`, but `src/poker/evaluator.ts` still labels `[8,14]` as `"Straight flush"`. Add the distinct Royal Flush label and tests.
10. **Add security/cache headers for `/app`.** Use a `_headers` file for CSP, `X-Content-Type-Options`, `Referrer-Policy`, `Permissions-Policy`, and long-lived caching for hashed assets.

## P1 — gameplay and web client

11. **Language toggle.** The web game UI is Vietnamese; the main API/errors/notices are English. Add `vi`/`en` switching with `i18next` or a small dictionary, and localize hand names, suits, ranks, errors, and table notices.
12. **Localize Royal Flush and all hand names.** Ensure `Straight Flush Royal Flush` displays cleanly as “Royal Flush / Thùng phá sảnh đỉnh” and test all nine hand categories.
13. **Accounts and persistent stats.** Add optional login to `/app`, or at least save display-name history, wins, hands played, net chips, and a leaderboard.
14. **Rebuy/top-up from D1 wallet.** Currently the web game rebuys to the in-memory starting stack; if unified with accounts, route through the D1 ledger.
15. **PWA + mobile improvements.** Add manifest/service worker, install prompt, safe-area handling, landscape support, and `navigator.wakeLock` while seated so the screen does not sleep mid-hand.
16. **Turn notifications.** Web notifications when it becomes your turn (tab hidden) and optional vibration/sound.
17. **Pre-action controls.** Add “check/fold”, “check”, and “call any” before your turn.
18. **Time bank and timeout UX.** Add time-bank tokens, a clear “timeout in Xs” ring, and protection against auto-fold if the app was backgrounded.
19. **Table features.** Add sit-out, leave-after-hand, auto-muck, show-one-card, rabbit hunt, hand replay, and “run it twice” later.
20. **More table config.** Current web game is fixed at 6 seats, 10/20 blinds, 1000 starting chips. Make seats, blinds, and starting stack configurable, and support 2–9 players.
21. **Bot improvements.** Bot difficulty levels, heads-up/tournament modes, and a “fill empty seats” option.
22. **Social features.** Table chat, quick emotes, spectator mode, invite links, and moderation.
23. **Accessibility and settings.** 4-color deck, colorblind-safe suits, larger cards, sound/music mute, reduced motion, keyboard shortcuts.
24. **Better showdown/result UI.** Show winning five cards, side-pot breakdown, net result animation, and a clear “next hand in Xs” countdown.
25. **Remove or retire the legacy Node harness.** `web/server/index.js` still imports `express`/`socket.io` but is not used by the Worker. Delete it or move it to `web/server-legacy/` with a README so future contributors do not edit the wrong server.

## P2 — backend and architecture improvements

26. **Move web-game room logic into TypeScript/ESM.** `WebPokerDO` imports CommonJS legacy files with `@ts-ignore`. Convert `roomManager`, `gameEngine`, `potManager`, `botAI`, and `deck` to typed modules and share protocol types with the client.
27. **Use one DO per room.** A global singleton DO serializes every room and loses every room at once. Per-room DOs isolate failures and scale naturally.
28. **Use alarms for all game timers.** Turn timeout, runout, next hand, bot delay, and room cleanup should be alarm-driven for hibernation.
29. **Store room/game history in D1.** Add tables for rooms, hands, results, and a web-game leaderboard if the game should have persistent history.
30. **API versioning + OpenAPI.** Current routes are `/api/...` with no schema. Add `/api/v1` or an OpenAPI doc, especially before Android and other clients.
31. **Observability.** Structured logs for room lifecycle, actions, errors, and DO evictions; track free-tier DO duration/requests and D1 writes.
32. **Stronger abuse/security controls for the main API.** Tighten `ALLOWED_ORIGINS=*`, add Turnstile/signup rate limits, per-user WS action limits, and `actionId` dedupe.
33. **Deployment docs.** Since Cloudflare is connected to the repo, document the exact build command (`npm run build` / `npm run deploy`) and whether assets are built before deploy. Ensure the dashboard build runs `npm run build:web`.
34. **CI checks.** Add GitHub Actions for `npm test`, `npm run test:web`, `npm run typecheck`, and a web build check.
35. **Backups and reconciliation.** D1 backup/restore runbook, expired-session cleanup, pending buy-in/cash-out reconciliation, and idle table cleanup.
36. **Android client.** Still not built. Next target is the Kotlin + Compose app with package `com.lycanld.richardtl.openpoker`, using bearer auth and the existing REST/WS API.

## Suggested next sprint

1. Persist web-game rooms in DO SQLite.
2. Replace the `Math.random` deck shuffle.
3. Add `WebPokerDO` / WebSocket integration tests.
4. Add room/action rate limits and message size caps.
5. Add `/app` security headers and a language toggle.
6. Decide whether `/app` should share accounts/wallets with the main backend.
7. Clean up legacy Node server code and move to typed modules.
