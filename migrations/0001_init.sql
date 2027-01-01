CREATE TABLE users (
  id TEXT PRIMARY KEY NOT NULL,
  username TEXT NOT NULL COLLATE NOCASE UNIQUE,
  display_name TEXT NOT NULL,
  password_hash TEXT NOT NULL,
  password_salt TEXT NOT NULL,
  password_iterations INTEGER NOT NULL,
  role TEXT NOT NULL DEFAULT 'player' CHECK (role IN ('player', 'admin')),
  created_at INTEGER NOT NULL,
  updated_at INTEGER NOT NULL
);

CREATE TABLE sessions (
  token_hash TEXT PRIMARY KEY NOT NULL,
  user_id TEXT NOT NULL,
  created_at INTEGER NOT NULL,
  expires_at INTEGER NOT NULL,
  last_seen_at INTEGER NOT NULL
);
CREATE INDEX idx_sessions_user ON sessions(user_id);
CREATE INDEX idx_sessions_expires ON sessions(expires_at);

CREATE TABLE wallets (
  user_id TEXT PRIMARY KEY NOT NULL,
  balance INTEGER NOT NULL CHECK (balance >= 0),
  updated_at INTEGER NOT NULL
);

CREATE TABLE chip_ledger (
  id TEXT PRIMARY KEY NOT NULL,
  user_id TEXT NOT NULL,
  delta INTEGER NOT NULL,
  kind TEXT NOT NULL,
  reference TEXT NOT NULL UNIQUE,
  metadata_json TEXT NOT NULL DEFAULT '{}',
  created_at INTEGER NOT NULL
);
CREATE INDEX idx_chip_ledger_user_created ON chip_ledger(user_id, created_at DESC);

CREATE TABLE tables (
  id TEXT PRIMARY KEY NOT NULL,
  code TEXT NOT NULL UNIQUE,
  name TEXT NOT NULL,
  owner_id TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'open' CHECK (status IN ('open', 'closed')),
  max_players INTEGER NOT NULL CHECK (max_players BETWEEN 2 AND 9),
  small_blind INTEGER NOT NULL CHECK (small_blind > 0),
  big_blind INTEGER NOT NULL CHECK (big_blind >= small_blind),
  min_buyin INTEGER NOT NULL CHECK (min_buyin > 0),
  max_buyin INTEGER NOT NULL CHECK (max_buyin >= min_buyin),
  action_timeout_ms INTEGER NOT NULL CHECK (action_timeout_ms BETWEEN 5000 AND 300000),
  created_at INTEGER NOT NULL,
  updated_at INTEGER NOT NULL
);
CREATE INDEX idx_tables_status_updated ON tables(status, updated_at DESC);

CREATE TABLE table_sessions (
  id TEXT PRIMARY KEY NOT NULL,
  table_id TEXT NOT NULL,
  user_id TEXT NOT NULL,
  buyin INTEGER NOT NULL CHECK (buyin > 0),
  status TEXT NOT NULL CHECK (status IN ('pending', 'active', 'cashout_pending', 'cashed_out', 'refunded')),
  created_at INTEGER NOT NULL,
  closed_at INTEGER,
  cashout_amount INTEGER
);
CREATE INDEX idx_table_sessions_table_status ON table_sessions(table_id, status);
CREATE INDEX idx_table_sessions_user_status ON table_sessions(user_id, status);
CREATE UNIQUE INDEX idx_table_sessions_one_live
  ON table_sessions(user_id)
  WHERE status IN ('pending', 'active', 'cashout_pending');
