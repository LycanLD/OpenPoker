import type { TableConfig } from "./poker/types";

export type UserRow = {
  id: string;
  username: string;
  display_name: string;
  avatar_url: string | null;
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
  avatarUrl: string | null;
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
    avatarUrl: user.avatar_url || null,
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
    `SELECT id, username, display_name, avatar_url, password_hash, password_salt,
      password_iterations, role, created_at, updated_at
     FROM users WHERE id = ?`,
  )
    .bind(userId)
    .first<UserRow>();
}

export async function getUserByUsername(env: Env, username: string): Promise<UserRow | null> {
  return env.DB.prepare(
    `SELECT id, username, display_name, avatar_url, password_hash, password_salt,
      password_iterations, role, created_at, updated_at
     FROM users WHERE username = ? COLLATE NOCASE`,
  )
    .bind(username)
    .first<UserRow>();
}

export async function updateUserProfile(
  env: Env,
  userId: string,
  username: string,
  displayName: string,
  avatarUrl: string | null,
  now = Date.now(),
): Promise<void> {
  await env.DB.prepare(
    `UPDATE users SET username = ?, display_name = ?, avatar_url = ?, updated_at = ? WHERE id = ?`,
  )
    .bind(username, displayName, avatarUrl, now, userId)
    .run();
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

export type FriendRequestView = {
  id: string;
  fromUserId: string;
  toUserId: string;
  createdAt: number;
  fromUser: PublicUser;
  toUser: PublicUser;
};

export type WebGameStats = {
  handsPlayed: number;
  handsWon: number;
  chipsNet: number;
  bestHandNet: number;
};

export async function listFriends(env: Env, userId: string): Promise<PublicUser[]> {
  const result = await env.DB.prepare(
    `SELECT u.id, u.username, u.display_name, u.avatar_url, u.role, u.created_at
     FROM friendships f JOIN users u ON u.id = f.friend_id
     WHERE f.user_id = ?
     ORDER BY u.display_name COLLATE NOCASE ASC`,
  )
    .bind(userId)
    .all<{
      id: string;
      username: string;
      display_name: string;
      avatar_url: string | null;
      role: "player" | "admin";
      created_at: number;
    }>();
  return result.results.map((row) => ({
    id: row.id,
    username: row.username,
    displayName: row.display_name,
    avatarUrl: row.avatar_url ?? null,
    role: row.role,
    createdAt: row.created_at,
  }));
}

export async function listFriendRequests(
  env: Env,
  userId: string,
): Promise<{ incoming: FriendRequestView[]; outgoing: FriendRequestView[] }> {
  const result = await env.DB.prepare(
    `SELECT r.id, r.from_user_id, r.to_user_id, r.created_at,
       uf.id AS from_id, uf.username AS from_username, uf.display_name AS from_display_name,
       uf.avatar_url AS from_avatar_url, uf.role AS from_role, uf.created_at AS from_created_at,
       ut.id AS to_id, ut.username AS to_username, ut.display_name AS to_display_name,
       ut.avatar_url AS to_avatar_url, ut.role AS to_role, ut.created_at AS to_created_at
     FROM friend_requests r
     JOIN users uf ON uf.id = r.from_user_id
     JOIN users ut ON ut.id = r.to_user_id
     WHERE r.status = 'pending' AND (r.to_user_id = ? OR r.from_user_id = ?)
     ORDER BY r.created_at DESC`,
  )
    .bind(userId, userId)
    .all<{
      id: string;
      from_user_id: string;
      to_user_id: string;
      created_at: number;
      from_id: string;
      from_username: string;
      from_display_name: string;
      from_avatar_url: string | null;
      from_role: "player" | "admin";
      from_created_at: number;
      to_id: string;
      to_username: string;
      to_display_name: string;
      to_avatar_url: string | null;
      to_role: "player" | "admin";
      to_created_at: number;
    }>();
  const incoming: FriendRequestView[] = [];
  const outgoing: FriendRequestView[] = [];
  for (const row of result.results) {
    const view: FriendRequestView = {
      id: row.id,
      fromUserId: row.from_user_id,
      toUserId: row.to_user_id,
      createdAt: row.created_at,
      fromUser: {
        id: row.from_id,
        username: row.from_username,
        displayName: row.from_display_name,
        avatarUrl: row.from_avatar_url,
        role: row.from_role,
        createdAt: row.from_created_at,
      },
      toUser: {
        id: row.to_id,
        username: row.to_username,
        displayName: row.to_display_name,
        avatarUrl: row.to_avatar_url,
        role: row.to_role,
        createdAt: row.to_created_at,
      },
    };
    if (row.to_user_id === userId) incoming.push(view);
    else outgoing.push(view);
  }
  return { incoming, outgoing };
}

export async function searchUsers(
  env: Env,
  query: string,
  excludeUserId: string,
  limit = 8,
): Promise<PublicUser[]> {
  const escaped = query.replace(/[\\%_]/g, "\\$&");
  const pattern = `%${escaped}%`;
  const safeLimit = Math.max(1, Math.min(20, Math.floor(limit)));
  const result = await env.DB.prepare(
    `SELECT id, username, display_name, avatar_url, role, created_at
     FROM users
     WHERE id != ? AND (username LIKE ? ESCAPE '\\' COLLATE NOCASE OR display_name LIKE ? ESCAPE '\\' COLLATE NOCASE)
     ORDER BY username COLLATE NOCASE ASC LIMIT ?`,
  )
    .bind(excludeUserId, pattern, pattern, safeLimit)
    .all<{
      id: string;
      username: string;
      display_name: string;
      avatar_url: string | null;
      role: "player" | "admin";
      created_at: number;
    }>();
  return result.results.map((row) => ({
    id: row.id,
    username: row.username,
    displayName: row.display_name,
    avatarUrl: row.avatar_url ?? null,
    role: row.role,
    createdAt: row.created_at,
  }));
}

export async function areFriends(env: Env, a: string, b: string): Promise<boolean> {
  const row = await env.DB.prepare(
    `SELECT 1 AS ok FROM friendships WHERE user_id = ? AND friend_id = ?`,
  )
    .bind(a, b)
    .first<{ ok: number }>();
  return Boolean(row);
}

export async function getWebGameStats(env: Env, userId: string): Promise<WebGameStats> {
  const row = await env.DB.prepare(
    `SELECT COUNT(*) AS hands_played,
       COALESCE(SUM(won), 0) AS hands_won,
       COALESCE(SUM(net), 0) AS chips_net,
       COALESCE(MAX(net), 0) AS best_hand_net
     FROM web_game_hand_results WHERE user_id = ?`,
  )
    .bind(userId)
    .first<{
      hands_played: number;
      hands_won: number;
      chips_net: number;
      best_hand_net: number;
    }>();
  return {
    handsPlayed: row?.hands_played ?? 0,
    handsWon: row?.hands_won ?? 0,
    chipsNet: row?.chips_net ?? 0,
    bestHandNet: row?.best_hand_net ?? 0,
  };
}
