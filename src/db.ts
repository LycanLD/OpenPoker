import type { TableConfig } from "./poker/types";

export type UserRow = {
  id: string;
  username: string;
  display_name: string;
  password_hash: string;
  password_salt: string;
  password_iterations: number;
  role: "player" | "admin";
  created_at: number;
  updated_at: number;
};

export type PublicUser = {
  id: string;
  username: string;
  displayName: string;
  role: "player" | "admin";
  createdAt: number;
};

export type WalletRow = {
  user_id: string;
  balance: number;
  updated_at: number;
};

export type SessionRow = {
  token_hash: string;
  user_id: string;
  created_at: number;
  expires_at: number;
  last_seen_at: number;
};

export type TableRow = {
  id: string;
  code: string;
  name: string;
  owner_id: string;
  status: "open" | "closed";
  max_players: number;
  small_blind: number;
  big_blind: number;
  min_buyin: number;
  max_buyin: number;
  action_timeout_ms: number;
  created_at: number;
  updated_at: number;
};

export type TableSessionStatus =
  | "pending"
  | "active"
  | "cashout_pending"
  | "cashed_out"
  | "refunded";

export type TableSessionRow = {
  id: string;
  table_id: string;
  user_id: string;
  buyin: number;
  status: TableSessionStatus;
  created_at: number;
  closed_at: number | null;
  cashout_amount: number | null;
};

export type LedgerRow = {
  id: string;
  user_id: string;
  delta: number;
  kind: string;
  reference: string;
  metadata_json: string;
  created_at: number;
};

export function publicUser(user: UserRow): PublicUser {
  return {
    id: user.id,
    username: user.username,
    displayName: user.display_name,
    role: user.role,
    createdAt: user.created_at,
  };
}

export function rowToTableConfig(row: TableRow, nextHandDelayMs = 5_000): TableConfig {
  return {
    id: row.id,
    code: row.code,
    name: row.name,
    ownerId: row.owner_id,
    maxPlayers: row.max_players,
    smallBlind: row.small_blind,
    bigBlind: row.big_blind,
    minBuyin: row.min_buyin,
    maxBuyin: row.max_buyin,
    actionTimeoutMs: row.action_timeout_ms,
    nextHandDelayMs,
    createdAt: row.created_at,
  };
}

export async function getUserById(env: Env, userId: string): Promise<UserRow | null> {
  return env.DB.prepare(
    `SELECT id, username, display_name, password_hash, password_salt,
      password_iterations, role, created_at, updated_at
     FROM users WHERE id = ?`,
  )
    .bind(userId)
    .first<UserRow>();
}

export async function getUserByUsername(env: Env, username: string): Promise<UserRow | null> {
  return env.DB.prepare(
    `SELECT id, username, display_name, password_hash, password_salt,
      password_iterations, role, created_at, updated_at
     FROM users WHERE username = ? COLLATE NOCASE`,
  )
    .bind(username)
    .first<UserRow>();
}

export async function getWallet(env: Env, userId: string): Promise<WalletRow | null> {
  return env.DB.prepare(
    `SELECT user_id, balance, updated_at FROM wallets WHERE user_id = ?`,
  )
    .bind(userId)
    .first<WalletRow>();
}

export async function getLedger(
  env: Env,
  userId: string,
  limit = 50,
): Promise<LedgerRow[]> {
  const safeLimit = Math.max(1, Math.min(100, Math.floor(limit)));
  const result = await env.DB.prepare(
    `SELECT id, user_id, delta, kind, reference, metadata_json, created_at
     FROM chip_ledger WHERE user_id = ?
     ORDER BY created_at DESC LIMIT ?`,
  )
    .bind(userId, safeLimit)
    .all<LedgerRow>();
  return result.results;
}

export async function getTableById(env: Env, tableId: string): Promise<TableRow | null> {
  return env.DB.prepare(
    `SELECT id, code, name, owner_id, status, max_players, small_blind, big_blind,
      min_buyin, max_buyin, action_timeout_ms, created_at, updated_at
     FROM tables WHERE id = ?`,
  )
    .bind(tableId)
    .first<TableRow>();
}

export async function getTableByCode(env: Env, code: string): Promise<TableRow | null> {
  return env.DB.prepare(
    `SELECT id, code, name, owner_id, status, max_players, small_blind, big_blind,
      min_buyin, max_buyin, action_timeout_ms, created_at, updated_at
     FROM tables WHERE code = ? COLLATE NOCASE`,
  )
    .bind(code)
    .first<TableRow>();
}

export async function listOpenTables(env: Env, limit = 50): Promise<TableRow[]> {
  const safeLimit = Math.max(1, Math.min(100, Math.floor(limit)));
  const result = await env.DB.prepare(
    `SELECT id, code, name, owner_id, status, max_players, small_blind, big_blind,
      min_buyin, max_buyin, action_timeout_ms, created_at, updated_at
     FROM tables WHERE status = 'open'
     ORDER BY updated_at DESC LIMIT ?`,
  )
    .bind(safeLimit)
    .all<TableRow>();
  return result.results;
}

export async function getLiveTableSession(
  env: Env,
  userId: string,
): Promise<TableSessionRow | null> {
  return env.DB.prepare(
    `SELECT id, table_id, user_id, buyin, status, created_at, closed_at, cashout_amount
     FROM table_sessions
     WHERE user_id = ? AND status IN ('pending', 'active', 'cashout_pending')
     ORDER BY created_at DESC LIMIT 1`,
  )
    .bind(userId)
    .first<TableSessionRow>();
}

export async function getTableSessionById(
  env: Env,
  sessionId: string,
): Promise<TableSessionRow | null> {
  return env.DB.prepare(
    `SELECT id, table_id, user_id, buyin, status, created_at, closed_at, cashout_amount
     FROM table_sessions WHERE id = ?`,
  )
    .bind(sessionId)
    .first<TableSessionRow>();
}

export async function getLatestTableSession(
  env: Env,
  tableId: string,
  userId: string,
): Promise<TableSessionRow | null> {
  return env.DB.prepare(
    `SELECT id, table_id, user_id, buyin, status, created_at, closed_at, cashout_amount
     FROM table_sessions
     WHERE table_id = ? AND user_id = ?
     ORDER BY created_at DESC LIMIT 1`,
  )
    .bind(tableId, userId)
    .first<TableSessionRow>();
}

export async function listLeaderboard(
  env: Env,
  limit = 50,
): Promise<Array<{ userId: string; username: string; displayName: string; balance: number }>> {
  const safeLimit = Math.max(1, Math.min(100, Math.floor(limit)));
  const result = await env.DB.prepare(
    `SELECT w.user_id, u.username, u.display_name, w.balance
     FROM wallets w JOIN users u ON u.id = w.user_id
     ORDER BY w.balance DESC, u.username ASC LIMIT ?`,
  )
    .bind(safeLimit)
    .all<{ user_id: string; username: string; display_name: string; balance: number }>();
  return result.results.map((row) => ({
    userId: row.user_id,
    username: row.username,
    displayName: row.display_name,
    balance: row.balance,
  }));
}

export function envInt(env: Env, key: keyof Env, fallback: number): number {
  const raw = env[key];
  if (typeof raw === "number" && Number.isFinite(raw)) return Math.floor(raw);
  if (typeof raw === "string" && raw.trim() !== "") {
    const parsed = Number.parseInt(raw, 10);
    if (Number.isFinite(parsed)) return parsed;
  }
  return fallback;
}
