import {
  authenticate,
  clearSessionCookie,
  createSession,
  extractToken,
  getClientIp,
  hashToken,
  randomHex,
  revokeSession,
  revokeToken,
  setSessionCookie,
  type AuthContext,
} from "./auth";
import {
  areFriends,
  envInt,
  getLatestTableSession,
  getLedger,
  getLiveTableSession,
  getTableByCode,
  getTableById,
  getTableSessionById,
  getUserById,
  getUserByUsername,
  getWallet,
  updateUserProfile,
  getWebGameStats,
  listFriendRequests,
  listFriends,
  listLeaderboard,
  listOpenTables,
  publicUser,
  rowToTableConfig,
  searchUsers,
  type TableRow,
  type TableSessionRow,
  type UserRow,
  type WalletRow,
} from "./db";
import {
  ApiError,
  apiError,
  applyCors,
  assertCsrfSafe,
  isValidDisplayName,
  isValidPassword,
  isValidUsername,
  jsonResponse,
  parseBoundedInt,
  parsePositiveInt,
  preflight,
  readJson,
} from "./http";
import { PokerError, type CashoutResult, type JoinResult } from "./poker/engine";
import type { TableConfig, TableSummary } from "./poker/types";

export { AuthDO } from "./do/AuthDO";
export { PokerTableDO } from "./do/PokerTableDO";
export { WebPokerDO } from "./do/WebPokerDO";

const PASSWORD_ITERATIONS = 100_000;
const TABLE_CODE_ALPHABET = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
const SERVICE_INFO = {
  name: "OpenPoker",
  version: "0.1.0",
  description: "Play-money Texas Hold'em backend on Cloudflare Workers, D1, and Durable Objects.",
  endpoints: {
    health: "GET /health",
    register: "POST /api/auth/register",
    login: "POST /api/auth/login",
    logout: "POST /api/auth/logout",
    me: "GET /api/auth/me",
    account: "GET /api/account",
    ledger: "GET /api/account/ledger",
    dailyClaim: "POST /api/account/daily-claim",
    tables: "GET /api/tables",
    createTable: "POST /api/tables",
    lookupTable: "GET /api/tables/by-code/:code",
    table: "GET /api/tables/:id",
    buyIn: "POST /api/tables/:id/buy-in",
    leave: "POST /api/tables/:id/leave",
    start: "POST /api/tables/:id/start",
    sitOut: "POST /api/tables/:id/sit-out",
    close: "POST /api/tables/:id/close",
    history: "GET /api/tables/:id/history",
    websocket: "GET /api/tables/:id/ws",
    leaderboard: "GET /api/leaderboard",
  },
};

function tableStub(env: Env, tableId: string) {
  if (typeof env.TABLES.getByName === "function") {
    return env.TABLES.getByName(tableId);
  }
  return env.TABLES.get(env.TABLES.idFromName(tableId));
}

function authStub(env: Env) {
  if (typeof env.AUTH.getByName === "function") {
    return env.AUTH.getByName("global");
  }
  return env.AUTH.get(env.AUTH.idFromName("global"));
}

function webGameStub(env: Env) {
  if (typeof env.WEB_GAME.getByName === "function") {
    return env.WEB_GAME.getByName("global");
  }
  return env.WEB_GAME.get(env.WEB_GAME.idFromName("global"));
}

function isUniqueError(error: unknown): boolean {
  const message = error instanceof Error ? error.message : String(error);
  return /UNIQUE constraint failed|constraint failed: UNIQUE/i.test(message);
}

function isCheckError(error: unknown): boolean {
  const message = error instanceof Error ? error.message : String(error);
  return /CHECK constraint failed|constraint failed: CHECK/i.test(message);
}

function accountPayload(user: UserRow, wallet: WalletRow | null) {
  return {
    user: publicUser(user),
    wallet: wallet
      ? { balance: wallet.balance, updatedAt: wallet.updated_at }
      : { balance: 0, updatedAt: null },
  };
}

async function requireAuth(request: Request, env: Env): Promise<AuthContext> {
  const auth = await authenticate(request, env);
  if (!auth) throw new ApiError(401, "UNAUTHENTICATED", "Sign in required.");
  assertCsrfSafe(request, auth.via, env);
  return auth;
}

function tableConfigFromRow(row: TableRow, env: Env): TableConfig {
  return rowToTableConfig(row, envInt(env, "DEFAULT_NEXT_HAND_DELAY_MS", 5_000));
}

function fallbackSummary(row: TableRow, env: Env): TableSummary {
  return {
    id: row.id,
    code: row.code,
    name: row.name,
    ownerId: row.owner_id,
    status: row.status,
    phase: row.status === "closed" ? "closed" : "waiting",
    started: false,
    handNumber: 0,
    players: 0,
    seated: 0,
    maxPlayers: row.max_players,
    smallBlind: row.small_blind,
    bigBlind: row.big_blind,
    minBuyin: row.min_buyin,
    maxBuyin: row.max_buyin,
    actionTimeoutMs: row.action_timeout_ms,
    updatedAt: row.updated_at,
  };
}

async function getTableSummary(env: Env, row: TableRow): Promise<TableSummary> {
  try {
    const summary = await tableStub(env, row.id).getSummary();
    if (summary) return summary;
  } catch (error) {
    console.error(`Unable to load table summary for ${row.id}:`, error);
  }
  return fallbackSummary(row, env);
}

async function getTableRowOrThrow(env: Env, tableId: string): Promise<TableRow> {
  const row = await getTableById(env, tableId);
  if (!row) throw new ApiError(404, "TABLE_NOT_FOUND", "Table not found.");
  return row;
}

function randomInt(max: number): number {
  const limit = Math.floor(0x1_0000_0000 / max) * max;
  const buffer = new Uint32Array(1);
  do {
    crypto.getRandomValues(buffer);
  } while (buffer[0]! >= limit);
  return buffer[0]! % max;
}

function generateTableCode(): string {
  let code = "";
  for (let index = 0; index < 6; index += 1) {
    code += TABLE_CODE_ALPHABET[randomInt(TABLE_CODE_ALPHABET.length)];
  }
  return code;
}

function tableId(): string {
  return `tbl_${crypto.randomUUID()}`;
}

function ledgerId(): string {
  return `led_${crypto.randomUUID()}`;
}

function sessionId(): string {
  return `ts_${crypto.randomUUID()}`;
}

function successResponse(
  request: Request,
  data: unknown,
  status: number,
  session: { token: string; maxAgeSeconds: number },
): Response {
  const response = jsonResponse(data, status);
  setSessionCookie(response, session.token, request, session.maxAgeSeconds);
  return response;
}

async function handleHealth(env: Env): Promise<Response> {
  const started = Date.now();
  await env.DB.prepare("SELECT 1 AS ok").first();
  return jsonResponse({
    ok: true,
    service: "openpoker",
    database: true,
    time: new Date().toISOString(),
    latencyMs: Date.now() - started,
  });
}

async function handleRegister(request: Request, env: Env): Promise<Response> {
  const body = await readJson<Record<string, unknown>>(request);
  if (!isValidUsername(body.username)) {
    throw new ApiError(400, "INVALID_USERNAME", "Username must be 3-20 letters, numbers, _ or -.");
  }
  const username = body.username;
  const displayName = body.displayName === undefined ? username : body.displayName;
  if (!isValidDisplayName(displayName)) {
    throw new ApiError(400, "INVALID_DISPLAY_NAME", "Display name must be 1-24 visible characters.");
  }
  if (!isValidPassword(body.password)) {
    throw new ApiError(400, "INVALID_PASSWORD", "Password must be 8-128 characters.");
  }
  const expectedCode = typeof env.SIGNUP_CODE === "string" ? env.SIGNUP_CODE.trim() : "";
  if (expectedCode) {
    const supplied = typeof body.inviteCode === "string" ? body.inviteCode.trim() : "";
    if (supplied !== expectedCode) {
      throw new ApiError(403, "INVITE_REQUIRED", "A valid invite code is required to register.");
    }
  }

  const existing = await getUserByUsername(env, username);
  if (existing) throw new ApiError(409, "USERNAME_TAKEN", "That username is already taken.");

  const now = Date.now();
  const userId = `usr_${crypto.randomUUID()}`;
  const salt = randomHex(16);
  const passwordHash = await authStub(env).derivePassword(body.password, salt, PASSWORD_ITERATIONS);
  const initialChips = Math.max(0, envInt(env, "INITIAL_CHIPS", 1_000));
  const walletId = userId;

  try {
    await env.DB.batch([
      env.DB.prepare(
        `INSERT INTO users (id, username, display_name, password_hash, password_salt,
          password_iterations, role, created_at, updated_at)
         VALUES (?, ?, ?, ?, ?, ?, 'player', ?, ?)`,
      ).bind(userId, username, displayName.trim(), passwordHash, salt, PASSWORD_ITERATIONS, now, now),
      env.DB.prepare(
        `INSERT INTO wallets (user_id, balance, updated_at) VALUES (?, ?, ?)`,
      ).bind(walletId, initialChips, now),
      env.DB.prepare(
        `INSERT INTO chip_ledger (id, user_id, delta, kind, reference, metadata_json, created_at)
         VALUES (?, ?, ?, 'signup_bonus', ?, '{}', ?)`,
      ).bind(ledgerId(), userId, initialChips, `signup:${userId}`, now),
    ]);
  } catch (error) {
    if (isUniqueError(error)) throw new ApiError(409, "USERNAME_TAKEN", "That username is already taken.");
    throw error;
  }

  const user = await getUserById(env, userId);
  if (!user) throw new ApiError(500, "USER_CREATE_FAILED", "Could not create the account.");
  const wallet = await getWallet(env, userId);
  const session = await createSession(env, userId, now);
  const response = successResponse(
    request,
    { ...accountPayload(user, wallet), token: session.token },
    201,
    session,
  );
  return response;
}

async function handleLogin(request: Request, env: Env): Promise<Response> {
  const body = await readJson<Record<string, unknown>>(request);
  if (typeof body.username !== "string" || body.username.trim().length === 0) {
    throw new ApiError(400, "INVALID_INPUT", "Username is required.");
  }
  if (typeof body.password !== "string" || body.password.length === 0) {
    throw new ApiError(400, "INVALID_INPUT", "Password is required.");
  }
  const username = body.username.trim();
  const password = body.password;
  const rateKey = `${getClientIp(request)}:${username.toLowerCase()}`;
  const auth = authStub(env);
  const rate = await auth.checkLoginAllowed(rateKey);
  if (!rate.allowed) {
    throw new ApiError(
      429,
      "RATE_LIMITED",
      `Too many login attempts. Try again in ${rate.retryAfterSeconds} seconds.`,
    );
  }

  const user = await getUserByUsername(env, username);
  if (!user) {
    await auth.verifyPassword(
      password,
      "00000000000000000000000000000000",
      PASSWORD_ITERATIONS,
      "0".repeat(64),
    );
    await auth.recordLoginFailure(rateKey);
    throw new ApiError(401, "INVALID_CREDENTIALS", "Invalid username or password.");
  }

  const valid = await auth.verifyPassword(
    password,
    user.password_salt,
    user.password_iterations,
    user.password_hash,
  );
  if (!valid) {
    await auth.recordLoginFailure(rateKey);
    throw new ApiError(401, "INVALID_CREDENTIALS", "Invalid username or password.");
  }
  await auth.clearLoginFailures(rateKey);

  const now = Date.now();
  const wallet = await getWallet(env, user.id);
  const session = await createSession(env, user.id, now);
  return successResponse(
    request,
    { ...accountPayload(user, wallet), token: session.token },
    200,
    session,
  );
}

async function handleUpdateProfile(request: Request, env: Env): Promise<Response> {
  const auth = await requireAuth(request, env);
  const body = await readJson<Record<string, unknown>>(request);
  const username = body.username;
  if (!isValidUsername(username)) {
    throw new ApiError(400, "INVALID_USERNAME", "Username must be 3-20 letters, numbers, _ or -.");
  }
  const existing = await getUserByUsername(env, username);
  if (existing && existing.id !== auth.user.id) {
    throw new ApiError(409, "USERNAME_TAKEN", "That username is already taken.");
  }
  const displayName = body.displayName;
  if (!isValidDisplayName(displayName)) {
    throw new ApiError(400, "INVALID_DISPLAY_NAME", "Display name must be 1-24 visible characters.");
  }
  const avatarUrl = body.avatarUrl;
  if (avatarUrl !== null && avatarUrl !== undefined && typeof avatarUrl !== "string") {
    throw new ApiError(400, "INVALID_AVATAR", "Avatar must be an image data URL or empty.");
  }
  const normalizedAvatar = typeof avatarUrl === "string" && avatarUrl ? avatarUrl : null;
  if (normalizedAvatar && (!/^data:image\/(png|jpeg|webp|gif);base64,/.test(normalizedAvatar) || normalizedAvatar.length > 350_000)) {
    throw new ApiError(400, "INVALID_AVATAR", "Avatar image must be a supported image under 256 KB.");
  }
  try {
    await updateUserProfile(env, auth.user.id, username.trim(), displayName.trim(), normalizedAvatar);
  } catch (error) {
    if (isUniqueError(error)) throw new ApiError(409, "USERNAME_TAKEN", "That username is already taken.");
    throw error;
  }
  const user = await getUserById(env, auth.user.id);
  if (!user) throw new ApiError(404, "USER_NOT_FOUND", "User not found.");
  return jsonResponse({ user: publicUser(user), wallet: await getWallet(env, user.id) });
}

async function handleLogout(request: Request, env: Env): Promise<Response> {
  const token = extractToken(request);
  if (token) await revokeToken(env, token.token);
  const response = jsonResponse({ ok: true });
  clearSessionCookie(response, request);
  return response;
}

async function handleMe(request: Request, env: Env): Promise<Response> {
  const auth = await requireAuth(request, env);
  const wallet = await getWallet(env, auth.user.id);
  return jsonResponse(accountPayload(auth.user, wallet));
}

async function handleSession(request: Request, env: Env): Promise<Response> {
  const auth = await authenticate(request, env);
  if (!auth) return jsonResponse({ user: null, wallet: null });
  const wallet = await getWallet(env, auth.user.id);
  return jsonResponse(accountPayload(auth.user, wallet));
}

async function handleLedger(request: Request, env: Env): Promise<Response> {
  const auth = await requireAuth(request, env);
  const url = new URL(request.url);
  const limitRaw = url.searchParams.get("limit");
  const limit = limitRaw ? parseBoundedInt(Number(limitRaw), "limit", 1, 100) : 50;
  const entries = await getLedger(env, auth.user.id, limit);
  return jsonResponse({
    entries: entries.map((entry) => ({
      id: entry.id,
      delta: entry.delta,
      kind: entry.kind,
      reference: entry.reference,
      metadata: JSON.parse(entry.metadata_json) as unknown,
      createdAt: entry.created_at,
    })),
  });
}

async function handleDailyClaim(request: Request, env: Env): Promise<Response> {
  const auth = await requireAuth(request, env);
  const live = await getLiveTableSession(env, auth.user.id);
  if (live) {
    throw new ApiError(409, "AT_TABLE", "Leave your table before claiming daily chips.");
  }
  const now = Date.now();
  const day = new Date(now).toISOString().slice(0, 10);
  const threshold = Math.max(0, envInt(env, "DAILY_CLAIM_THRESHOLD", 100));
  const amount = Math.max(1, envInt(env, "DAILY_CLAIM_AMOUNT", 200));
  const reference = `daily_claim:${auth.user.id}:${day}`;
  const id = ledgerId();

  let updated = 0;
  try {
    const results = await env.DB.batch([
      env.DB.prepare(
        `INSERT INTO chip_ledger (id, user_id, delta, kind, reference, metadata_json, created_at)
         SELECT ?, ?, ?, 'daily_claim', ?, '{}', ?
         WHERE EXISTS (SELECT 1 FROM wallets WHERE user_id = ? AND balance < ?)`,
      ).bind(id, auth.user.id, amount, reference, now, auth.user.id, threshold),
      env.DB.prepare(
        `UPDATE wallets SET balance = balance + ?, updated_at = ?
         WHERE user_id = ? AND balance < ?`,
      ).bind(amount, now, auth.user.id, threshold),
    ]);
    updated = results[1]?.meta.changes ?? 0;
  } catch (error) {
    if (isUniqueError(error)) {
      throw new ApiError(409, "ALREADY_CLAIMED", "You already claimed today's chips.");
    }
    throw error;
  }

  if (updated === 0) {
    const wallet = await getWallet(env, auth.user.id);
    throw new ApiError(
      409,
      "CLAIM_NOT_AVAILABLE",
      `Daily claims are available when your wallet is below ${threshold} chips. Current balance: ${wallet?.balance ?? 0}.`,
    );
  }

  const wallet = await getWallet(env, auth.user.id);
  return jsonResponse({
    ok: true,
    claimed: amount,
    ...accountPayload(auth.user, wallet),
  });
}

async function handleListTables(request: Request, env: Env): Promise<Response> {
  await requireAuth(request, env);
  const rows = await listOpenTables(env);
  const tables = await Promise.all(rows.map((row) => getTableSummary(env, row)));
  return jsonResponse({ tables });
}

async function handleCreateTable(request: Request, env: Env): Promise<Response> {
  const auth = await requireAuth(request, env);
  const body = await readJson<Record<string, unknown>>(request);
  const name = typeof body.name === "string" ? body.name.trim() : "";
  if (name.length < 1 || name.length > 40 || /[\u0000-\u001f\u007f]/.test(name)) {
    throw new ApiError(400, "INVALID_NAME", "Table name must be 1-40 visible characters.");
  }
  const smallBlind = parseBoundedInt(body.smallBlind, "smallBlind", 1, 1_000_000);
  const bigBlind = parseBoundedInt(body.bigBlind, "bigBlind", smallBlind, 1_000_000);
  const minBuyin = parseBoundedInt(body.minBuyin, "minBuyin", bigBlind, 10_000_000);
  const maxBuyin = parseBoundedInt(body.maxBuyin, "maxBuyin", minBuyin, 10_000_000);
  const maxPlayers =
    body.maxPlayers === undefined ? 6 : parseBoundedInt(body.maxPlayers, "maxPlayers", 2, 9);
  const actionTimeoutMs =
    body.actionTimeoutMs === undefined
      ? envInt(env, "DEFAULT_ACTION_TIMEOUT_MS", 30_000)
      : parseBoundedInt(body.actionTimeoutMs, "actionTimeoutMs", 5_000, 300_000);
  const now = Date.now();
  const id = tableId();
  const ownerId = auth.user.id;

  let code = "";
  let inserted = false;
  for (let attempt = 0; attempt < 8; attempt += 1) {
    code = generateTableCode();
    try {
      await env.DB.prepare(
        `INSERT INTO tables (id, code, name, owner_id, status, max_players, small_blind,
          big_blind, min_buyin, max_buyin, action_timeout_ms, created_at, updated_at)
         VALUES (?, ?, ?, ?, 'open', ?, ?, ?, ?, ?, ?, ?, ?)`,
      )
        .bind(
          id,
          code,
          name,
          ownerId,
          maxPlayers,
          smallBlind,
          bigBlind,
          minBuyin,
          maxBuyin,
          actionTimeoutMs,
          now,
          now,
        )
        .run();
      inserted = true;
      break;
    } catch (error) {
      if (isUniqueError(error)) continue;
      throw error;
    }
  }
  if (!inserted) throw new ApiError(500, "TABLE_CODE_FAILED", "Could not generate a table code.");

  const config: TableConfig = {
    id,
    code,
    name,
    ownerId,
    maxPlayers,
    smallBlind,
    bigBlind,
    minBuyin,
    maxBuyin,
    actionTimeoutMs,
    nextHandDelayMs: envInt(env, "DEFAULT_NEXT_HAND_DELAY_MS", 5_000),
    createdAt: now,
  };

  try {
    const summary = await tableStub(env, id).initTable(config);
    return jsonResponse({ table: summary }, 201);
  } catch (error) {
    console.error("Table DO initialization failed:", error);
    await env.DB.prepare("DELETE FROM tables WHERE id = ?").bind(id).run().catch(() => undefined);
    throw new ApiError(500, "TABLE_INIT_FAILED", "Could not initialize the table.");
  }
}

async function handleLookupTable(request: Request, env: Env, code: string): Promise<Response> {
  await requireAuth(request, env);
  const row = await getTableByCode(env, code);
  if (!row) throw new ApiError(404, "TABLE_NOT_FOUND", "No table exists with that code.");
  return jsonResponse({ table: await getTableSummary(env, row) });
}

async function handleGetTable(request: Request, env: Env, tableIdValue: string): Promise<Response> {
  await requireAuth(request, env);
  const row = await getTableRowOrThrow(env, tableIdValue);
  return jsonResponse({ table: await getTableSummary(env, row) });
}

async function refundTableSession(
  env: Env,
  session: TableSessionRow,
  now: number,
): Promise<void> {
  try {
    await env.DB.batch([
      env.DB.prepare(
        `UPDATE wallets SET balance = balance + ?, updated_at = ? WHERE user_id = ?`,
      ).bind(session.buyin, now, session.user_id),
      env.DB.prepare(
        `INSERT INTO chip_ledger (id, user_id, delta, kind, reference, metadata_json, created_at)
         VALUES (?, ?, ?, 'buyin_refund', ?, ?, ?)`,
      ).bind(
        ledgerId(),
        session.user_id,
        session.buyin,
        `refund:${session.id}`,
        JSON.stringify({ tableId: session.table_id, reason: "buyin_refund" }),
        now,
      ),
      env.DB.prepare(
        `UPDATE table_sessions SET status = 'refunded', closed_at = ?, cashout_amount = 0
         WHERE id = ? AND status IN ('pending', 'active', 'cashout_pending')`,
      ).bind(now, session.id),
    ]);
  } catch (error) {
    if (!isUniqueError(error)) throw error;
  }
}

async function handleBuyIn(request: Request, env: Env, tableIdValue: string): Promise<Response> {
  const auth = await requireAuth(request, env);
  const table = await getTableRowOrThrow(env, tableIdValue);
  if (table.status !== "open") throw new ApiError(410, "TABLE_CLOSED", "This table is closed.");
  const body = await readJson<Record<string, unknown>>(request);
  const amount = parseBoundedInt(body.amount, "amount", table.min_buyin, table.max_buyin);
  const seat =
    body.seat === undefined ? undefined : parseBoundedInt(body.seat, "seat", 0, table.max_players - 1);

  const now = Date.now();
  const live = await getLiveTableSession(env, auth.user.id);
  let session: TableSessionRow;

  if (live) {
    if (live.table_id !== tableIdValue) {
      throw new ApiError(409, "OTHER_TABLE", "Leave your current table before buying in elsewhere.");
    }
    if (live.status === "cashout_pending") {
      throw new ApiError(409, "CASHOUT_PENDING", "Your previous cash-out is still pending. Retry leave first.");
    }
    if (live.status === "active") {
      if (live.buyin !== amount) {
        throw new ApiError(409, "ALREADY_SEATED", "You are already seated with a different buy-in.");
      }
      session = live;
    } else if (live.status === "pending") {
      if (live.buyin !== amount) {
        throw new ApiError(409, "PENDING_BUYIN", "A different buy-in is already pending; retry that amount.");
      }
      session = live;
    } else {
      throw new ApiError(409, "SESSION_STATE", "Your table session is not active.");
    }
  } else {
    const wallet = await getWallet(env, auth.user.id);
    if (!wallet) throw new ApiError(500, "WALLET_MISSING", "Wallet is unavailable.");
    const id = sessionId();
    try {
      await env.DB.batch([
        env.DB.prepare(
          `UPDATE wallets SET balance = balance - ?, updated_at = ? WHERE user_id = ?`,
        ).bind(amount, now, auth.user.id),
        env.DB.prepare(
          `INSERT INTO chip_ledger (id, user_id, delta, kind, reference, metadata_json, created_at)
           VALUES (?, ?, ?, 'buyin', ?, ?, ?)`,
        ).bind(
          ledgerId(),
          auth.user.id,
          -amount,
          `buyin:${id}`,
          JSON.stringify({ tableId: tableIdValue }),
          now,
        ),
        env.DB.prepare(
          `INSERT INTO table_sessions (id, table_id, user_id, buyin, status, created_at)
           VALUES (?, ?, ?, ?, 'pending', ?)`,
        ).bind(id, tableIdValue, auth.user.id, amount, now),
      ]);
    } catch (error) {
      if (isCheckError(error)) {
        throw new ApiError(409, "INSUFFICIENT_CHIPS", "You do not have enough chips for that buy-in.");
      }
      if (isUniqueError(error)) {
        throw new ApiError(409, "BUYIN_IN_PROGRESS", "Another buy-in is already in progress.");
      }
      throw error;
    }
    const created = await getTableSessionById(env, id);
    if (!created) throw new ApiError(500, "BUYIN_FAILED", "Could not create the buy-in.");
    session = created;
  }

  if (session.buyin !== amount && live?.status === "pending") {
    throw new ApiError(409, "PENDING_BUYIN", "A different buy-in is already pending; retry that amount.");
  }

  let joinResult: JoinResult;
  try {
    joinResult = await tableStub(env, tableIdValue).joinTable({
      sessionId: session.id,
      userId: auth.user.id,
      displayName: auth.user.display_name,
      amount: session.buyin,
      seat,
    });
  } catch (error) {
    console.error("Table join RPC failed:", error);
    throw new ApiError(
      502,
      "TABLE_UNAVAILABLE",
      "The table is temporarily unavailable. Retry the buy-in; your chips are reserved.",
    );
  }

  if (!joinResult.ok) {
    if (session.status === "pending" && joinResult.code !== "SESSION_CLOSED") {
      await refundTableSession(env, session, Date.now());
    }
    throw new ApiError(409, joinResult.code, joinResult.message);
  }

  if (session.status === "pending") {
    try {
      await env.DB.prepare(
        `UPDATE table_sessions SET status = 'active' WHERE id = ? AND status = 'pending'`,
      )
        .bind(session.id)
        .run();
    } catch (error) {
      console.error("Could not mark table session active:", error);
    }
  }

  return jsonResponse({
    ok: true,
    seat: joinResult.seat,
    stack: joinResult.stack,
    alreadySeated: joinResult.alreadySeated,
    sessionId: session.id,
    table: await getTableSummary(env, table),
  });
}

async function creditCashout(
  env: Env,
  session: TableSessionRow,
  amount: number,
  now: number,
): Promise<void> {
  try {
    await env.DB.batch([
      env.DB.prepare(
        `UPDATE wallets SET balance = balance + ?, updated_at = ? WHERE user_id = ?`,
      ).bind(amount, now, session.user_id),
      env.DB.prepare(
        `INSERT INTO chip_ledger (id, user_id, delta, kind, reference, metadata_json, created_at)
         VALUES (?, ?, ?, 'cashout', ?, ?, ?)`,
      ).bind(
        ledgerId(),
        session.user_id,
        amount,
        `cashout:${session.id}`,
        JSON.stringify({ tableId: session.table_id }),
        now,
      ),
      env.DB.prepare(
        `UPDATE table_sessions SET status = 'cashed_out', closed_at = ?, cashout_amount = ?
         WHERE id = ? AND status IN ('pending', 'active', 'cashout_pending')`,
      ).bind(now, amount, session.id),
    ]);
  } catch (error) {
    if (isUniqueError(error)) {
      const latest = await getTableSessionById(env, session.id);
      if (latest?.status === "cashed_out") return;
    }
    throw error;
  }
}

async function handleLeave(request: Request, env: Env, tableIdValue: string): Promise<Response> {
  const auth = await requireAuth(request, env);
  const table = await getTableRowOrThrow(env, tableIdValue);
  const live = await getLiveTableSession(env, auth.user.id);
  if (live && live.table_id !== tableIdValue) {
    throw new ApiError(409, "OTHER_TABLE", "You are seated at a different table.");
  }

  let session: TableSessionRow | null = live;
  if (!session) {
    const latest = await getLatestTableSession(env, tableIdValue, auth.user.id);
    if (latest?.status === "cashed_out") {
      try {
        await tableStub(env, tableIdValue).ackCashout(latest.id);
      } catch {
        // Best effort only.
      }
      return jsonResponse({
        ok: true,
        alreadyCashedOut: true,
        amount: latest.cashout_amount ?? 0,
        sessionId: latest.id,
      });
    }
    if (latest?.status === "refunded") {
      return jsonResponse({ ok: true, alreadyRefunded: true, amount: 0, sessionId: latest.id });
    }
    throw new ApiError(404, "NOT_SEATED", "You are not seated at this table.");
  }
  if (session.table_id !== tableIdValue) {
    throw new ApiError(409, "OTHER_TABLE", "You are seated at a different table.");
  }

  const now = Date.now();
  let cashout: CashoutResult;
  try {
    cashout = await tableStub(env, tableIdValue).cashOut(session.id);
  } catch (error) {
    console.error("Table cash-out RPC failed:", error);
    throw new ApiError(
      502,
      "TABLE_UNAVAILABLE",
      "Could not reach the table to cash out. Retry leave; your stack is still safe at the table.",
    );
  }

  if (!cashout.ok) {
    if (cashout.code === "NOT_SEATED") {
      await refundTableSession(env, session, now);
      const wallet = await getWallet(env, auth.user.id);
      return jsonResponse({
        ok: true,
        refunded: true,
        amount: session.buyin,
        sessionId: session.id,
        ...accountPayload(auth.user, wallet),
      });
    }
    throw new ApiError(409, cashout.code, cashout.message);
  }

  await creditCashout(env, session, cashout.amount, now);
  try {
    await tableStub(env, tableIdValue).ackCashout(session.id);
  } catch (error) {
    console.error("Cash-out ack failed (safe to ignore, retry is idempotent):", error);
  }

  const wallet = await getWallet(env, auth.user.id);
  return jsonResponse({
    ok: true,
    amount: cashout.amount,
    sessionId: session.id,
    tableId: tableIdValue,
    ...accountPayload(auth.user, wallet),
    table: await getTableSummary(env, table),
  });
}

async function handleStart(request: Request, env: Env, tableIdValue: string): Promise<Response> {
  const auth = await requireAuth(request, env);
  const table = await getTableRowOrThrow(env, tableIdValue);
  const result = await tableStub(env, tableIdValue).startByUser(auth.user.id);
  if (!result.ok) throw new ApiError(409, result.code, result.message);
  return jsonResponse({ ok: true, table: await getTableSummary(env, table) });
}

async function handleSitOut(request: Request, env: Env, tableIdValue: string): Promise<Response> {
  const auth = await requireAuth(request, env);
  const table = await getTableRowOrThrow(env, tableIdValue);
  const body = await readJson<Record<string, unknown>>(request);
  if (typeof body.sittingOut !== "boolean") {
    throw new ApiError(400, "INVALID_INPUT", "sittingOut must be a boolean.");
  }
  const result = await tableStub(env, tableIdValue).setSitOut(auth.user.id, body.sittingOut);
  if (!result.ok) throw new ApiError(409, result.code, result.message);
  return jsonResponse({ ok: true, table: await getTableSummary(env, table) });
}

async function handleCloseTable(request: Request, env: Env, tableIdValue: string): Promise<Response> {
  const auth = await requireAuth(request, env);
  const table = await getTableRowOrThrow(env, tableIdValue);
  const result = await tableStub(env, tableIdValue).closeByUser(auth.user.id);
  if (!result.ok) throw new ApiError(409, result.code, result.message);
  await env.DB.prepare(`UPDATE tables SET status = 'closed', updated_at = ? WHERE id = ?`)
    .bind(Date.now(), tableIdValue)
    .run();
  return jsonResponse({ ok: true, table: await getTableSummary(env, { ...table, status: "closed" }) });
}

async function handleHistory(request: Request, env: Env, tableIdValue: string): Promise<Response> {
  await requireAuth(request, env);
  await getTableRowOrThrow(env, tableIdValue);
  const url = new URL(request.url);
  const limitRaw = url.searchParams.get("limit");
  const limit = limitRaw ? parseBoundedInt(Number(limitRaw), "limit", 1, 100) : 50;
  const hands = await tableStub(env, tableIdValue).getHistory(limit);
  return jsonResponse({ hands });
}

async function handleWebGameSocket(request: Request, env: Env): Promise<Response> {
  const auth = await authenticate(request, env);
  const upgrade = request.headers.get("Upgrade");
  if (!upgrade || upgrade.toLowerCase() !== "websocket") {
    throw new ApiError(426, "UPGRADE_REQUIRED", "Expected a WebSocket upgrade request.");
  }
  const headers = new Headers(request.headers);
  let userId: string;
  let displayName: string;
  let guest = false;
  if (auth) {
    userId = auth.user.id;
    displayName = auth.user.display_name;
  } else {
    const url = new URL(request.url);
    const guestId = url.searchParams.get("guestId") || "";
    const guestName = (url.searchParams.get("guestName") || "").trim().slice(0, 20);
    if (!/^guest_[a-zA-Z0-9-]{8,64}$/.test(guestId) || !guestName) {
      throw new ApiError(401, "UNAUTHENTICATED", "Log in or start a guest session to play.");
    }
    userId = guestId;
    displayName = guestName;
    guest = true;
  }
  headers.set("x-openpoker-user-id", userId);
  headers.set("x-openpoker-display-name", displayName);
  if (guest) headers.set("x-openpoker-guest", "1");
  else headers.delete("x-openpoker-guest");
  headers.delete("Cookie");
  headers.delete("Authorization");
  const doRequest = new Request(new URL(request.url), { method: "GET", headers });
  try {
    return await webGameStub(env).fetch(doRequest);
  } catch (error) {
    console.error("Web game WebSocket failed:", error);
    throw new ApiError(502, "WEB_GAME_UNAVAILABLE", "The web game table server is unavailable.");
  }
}

async function handleWebSocket(request: Request, env: Env, tableIdValue: string): Promise<Response> {
  const auth = await requireAuth(request, env);
  const table = await getTableRowOrThrow(env, tableIdValue);
  if (table.status !== "open") throw new ApiError(410, "TABLE_CLOSED", "This table is closed.");
  const upgrade = request.headers.get("Upgrade");
  if (!upgrade || upgrade.toLowerCase() !== "websocket") {
    throw new ApiError(426, "UPGRADE_REQUIRED", "Expected a WebSocket upgrade request.");
  }
  const live = await getLiveTableSession(env, auth.user.id);
  if (!live || live.table_id !== tableIdValue || live.status !== "active") {
    throw new ApiError(403, "NOT_SEATED", "Buy in before connecting to the table.");
  }

  const headers = new Headers(request.headers);
  headers.set("x-openpoker-user-id", auth.user.id);
  headers.delete("Cookie");
  headers.delete("Authorization");
  const internalUrl = new URL(`https://table.internal/${encodeURIComponent(tableIdValue)}/ws`);
  const doRequest = new Request(internalUrl, { method: "GET", headers });
  return tableStub(env, tableIdValue).fetch(doRequest);
}

async function handleFriends(request: Request, env: Env): Promise<Response> {
  const auth = await requireAuth(request, env);
  const [friends, requests] = await Promise.all([
    listFriends(env, auth.user.id),
    listFriendRequests(env, auth.user.id),
  ]);
  return jsonResponse({
    friends,
    incoming: requests.incoming,
    outgoing: requests.outgoing,
  });
}

async function handleSearchUsers(request: Request, env: Env): Promise<Response> {
  const auth = await requireAuth(request, env);
  const url = new URL(request.url);
  const query = (url.searchParams.get("q") ?? "").trim();
  if (query.length < 2) return jsonResponse({ users: [] });
  const users = await searchUsers(env, query, auth.user.id, 8);
  return jsonResponse({ users });
}

async function handleFriendRequest(request: Request, env: Env): Promise<Response> {
  const auth = await requireAuth(request, env);
  const body = await readJson<Record<string, unknown>>(request);
  const targetId = typeof body.userId === "string" ? body.userId.trim() : "";
  if (!targetId) throw new ApiError(400, "INVALID_INPUT", "userId is required.");
  if (targetId === auth.user.id) {
    throw new ApiError(400, "SELF_FRIEND", "You cannot add yourself as a friend.");
  }
  const target = await getUserById(env, targetId);
  if (!target) throw new ApiError(404, "USER_NOT_FOUND", "User not found.");
  if (await areFriends(env, auth.user.id, targetId)) {
    throw new ApiError(409, "ALREADY_FRIENDS", "You are already friends.");
  }

  const now = Date.now();
  const existing = await env.DB.prepare(
    `SELECT id, from_user_id, to_user_id, status
     FROM friend_requests
     WHERE status = 'pending' AND (
       (from_user_id = ? AND to_user_id = ?) OR (from_user_id = ? AND to_user_id = ?)
     )
     LIMIT 1`,
  )
    .bind(auth.user.id, targetId, targetId, auth.user.id)
    .first<{ id: string; from_user_id: string; to_user_id: string; status: string }>();

  if (existing) {
    if (existing.from_user_id === auth.user.id) {
      throw new ApiError(409, "REQUEST_PENDING", "Friend request is already pending.");
    }
    await env.DB.batch([
      env.DB.prepare(
        `UPDATE friend_requests SET status = 'accepted', responded_at = ? WHERE id = ?`,
      ).bind(now, existing.id),
      env.DB.prepare(
        `INSERT OR IGNORE INTO friendships (user_id, friend_id, created_at) VALUES (?, ?, ?)`,
      ).bind(auth.user.id, targetId, now),
      env.DB.prepare(
        `INSERT OR IGNORE INTO friendships (user_id, friend_id, created_at) VALUES (?, ?, ?)`,
      ).bind(targetId, auth.user.id, now),
    ]);
    return jsonResponse({ ok: true, status: "accepted" });
  }

  const requestId = `fr_${crypto.randomUUID()}`;
  try {
    await env.DB.prepare(
      `INSERT INTO friend_requests (id, from_user_id, to_user_id, status, created_at)
       VALUES (?, ?, ?, 'pending', ?)`,
    )
      .bind(requestId, auth.user.id, targetId, now)
      .run();
  } catch (error) {
    if (isUniqueError(error)) {
      throw new ApiError(409, "REQUEST_PENDING", "Friend request is already pending.");
    }
    throw error;
  }
  return jsonResponse({ ok: true, status: "pending", requestId }, 201);
}

async function handleFriendRespond(request: Request, env: Env): Promise<Response> {
  const auth = await requireAuth(request, env);
  const body = await readJson<Record<string, unknown>>(request);
  const requestId = typeof body.requestId === "string" ? body.requestId.trim() : "";
  if (!requestId || typeof body.accept !== "boolean") {
    throw new ApiError(400, "INVALID_INPUT", "requestId and accept are required.");
  }
  const friendRequest = await env.DB.prepare(
    `SELECT id, from_user_id, to_user_id, status
     FROM friend_requests WHERE id = ? AND to_user_id = ? AND status = 'pending'`,
  )
    .bind(requestId, auth.user.id)
    .first<{ id: string; from_user_id: string; to_user_id: string; status: string }>();
  if (!friendRequest) {
    throw new ApiError(404, "REQUEST_NOT_FOUND", "Friend request not found.");
  }
  const now = Date.now();
  if (!body.accept) {
    await env.DB.prepare(
      `UPDATE friend_requests SET status = 'declined', responded_at = ? WHERE id = ?`,
    )
      .bind(now, requestId)
      .run();
    return jsonResponse({ ok: true, status: "declined" });
  }
  await env.DB.batch([
    env.DB.prepare(
      `UPDATE friend_requests SET status = 'accepted', responded_at = ? WHERE id = ?`,
    ).bind(now, requestId),
    env.DB.prepare(
      `INSERT OR IGNORE INTO friendships (user_id, friend_id, created_at) VALUES (?, ?, ?)`,
    ).bind(auth.user.id, friendRequest.from_user_id, now),
    env.DB.prepare(
      `INSERT OR IGNORE INTO friendships (user_id, friend_id, created_at) VALUES (?, ?, ?)`,
    ).bind(friendRequest.from_user_id, auth.user.id, now),
  ]);
  return jsonResponse({ ok: true, status: "accepted" });
}

async function handleRemoveFriend(
  request: Request,
  env: Env,
  friendId: string,
): Promise<Response> {
  const auth = await requireAuth(request, env);
  await env.DB.prepare(
    `DELETE FROM friendships
     WHERE (user_id = ? AND friend_id = ?) OR (user_id = ? AND friend_id = ?)`,
  )
    .bind(auth.user.id, friendId, friendId, auth.user.id)
    .run();
  return jsonResponse({ ok: true });
}

async function handleWebGameStats(request: Request, env: Env): Promise<Response> {
  const auth = await requireAuth(request, env);
  const stats = await getWebGameStats(env, auth.user.id);
  return jsonResponse({ stats });
}

async function handleLeaderboard(request: Request, env: Env): Promise<Response> {
  await requireAuth(request, env);
  const leaderboard = await listLeaderboard(env);
  return jsonResponse({ leaderboard });
}

async function route(request: Request, env: Env): Promise<Response> {
  const url = new URL(request.url);
  const method = request.method.toUpperCase();
  const segments = url.pathname.split("/").filter((segment) => segment.length > 0);

  if (method === "GET" && (url.pathname === "/" || url.pathname === "/app")) {
    return Response.redirect(new URL("/app/", url).toString(), 302);
  }
  if (method === "GET" && url.pathname === "/health") {
    return handleHealth(env);
  }
  if (method === "GET" && url.pathname === "/api/web-game/ws") {
    return handleWebGameSocket(request, env);
  }

  if (segments[0] !== "api") throw new ApiError(404, "NOT_FOUND", "Route not found.");

  if (segments[1] === "auth") {
    if (segments[2] === "register" && segments.length === 3 && method === "POST") {
      return handleRegister(request, env);
    }
    if (segments[2] === "login" && segments.length === 3 && method === "POST") {
      return handleLogin(request, env);
    }
    if (segments[2] === "logout" && segments.length === 3 && method === "POST") {
      return handleLogout(request, env);
    }
    if (segments[2] === "profile" && segments.length === 3 && method === "PATCH") {
      return handleUpdateProfile(request, env);
    }
    if (segments[2] === "me" && segments.length === 3 && method === "GET") {
      return handleMe(request, env);
    }
    if (segments[2] === "session" && segments.length === 3 && method === "GET") {
      return handleSession(request, env);
    }
  }

  if (segments[1] === "account") {
    if (segments.length === 2 && method === "GET") {
      return handleMe(request, env);
    }
    if (segments[2] === "ledger" && segments.length === 3 && method === "GET") {
      return handleLedger(request, env);
    }
    if (segments[2] === "daily-claim" && segments.length === 3 && method === "POST") {
      return handleDailyClaim(request, env);
    }
  }

  if (segments[1] === "leaderboard" && segments.length === 2 && method === "GET") {
    return handleLeaderboard(request, env);
  }

  if (segments[1] === "users" && segments[2] === "search" && segments.length === 3 && method === "GET") {
    return handleSearchUsers(request, env);
  }

  if (segments[1] === "friends") {
    if (segments.length === 2 && method === "GET") return handleFriends(request, env);
    if (segments[2] === "request" && segments.length === 3 && method === "POST") {
      return handleFriendRequest(request, env);
    }
    if (segments[2] === "respond" && segments.length === 3 && method === "POST") {
      return handleFriendRespond(request, env);
    }
    if (segments.length === 3 && method === "DELETE") {
      return handleRemoveFriend(request, env, decodeURIComponent(segments[2]!));
    }
  }

  if (segments[1] === "web-game" && segments[2] === "stats" && segments.length === 3 && method === "GET") {
    return handleWebGameStats(request, env);
  }

  if (segments[1] === "tables") {
    if (segments.length === 2) {
      if (method === "GET") return handleListTables(request, env);
      if (method === "POST") return handleCreateTable(request, env);
    }
    if (segments[2] === "by-code" && segments.length === 4 && method === "GET") {
      return handleLookupTable(request, env, decodeURIComponent(segments[3]!));
    }
    const tableIdValue = segments[2];
    if (tableIdValue) {
      if (segments.length === 3 && method === "GET") {
        return handleGetTable(request, env, tableIdValue);
      }
      if (segments.length === 4) {
        const action = segments[3];
        if (action === "buy-in" && method === "POST") {
          return handleBuyIn(request, env, tableIdValue);
        }
        if (action === "leave" && method === "POST") {
          return handleLeave(request, env, tableIdValue);
        }
        if (action === "start" && method === "POST") {
          return handleStart(request, env, tableIdValue);
        }
        if (action === "sit-out" && method === "POST") {
          return handleSitOut(request, env, tableIdValue);
        }
        if (action === "close" && method === "POST") {
          return handleCloseTable(request, env, tableIdValue);
        }
        if (action === "history" && method === "GET") {
          return handleHistory(request, env, tableIdValue);
        }
        if (action === "ws" && method === "GET") {
          return handleWebSocket(request, env, tableIdValue);
        }
      }
    }
  }

  throw new ApiError(404, "NOT_FOUND", "Route not found.");
}

export default {
  async fetch(request: Request, env: Env, ctx: ExecutionContext): Promise<Response> {
    void ctx;
    if (request.method === "OPTIONS") return preflight(request, env);
    try {
      const response = await route(request, env);
      if (response.status === 101) return response;
      return applyCors(request, env, response);
    } catch (error) {
      if (error instanceof PokerError) {
        return applyCors(
          request,
          env,
          jsonResponse({ error: { code: error.code, message: error.message } }, 409),
        );
      }
      return applyCors(request, env, apiError(error));
    }
  },
} satisfies ExportedHandler<Env>;
