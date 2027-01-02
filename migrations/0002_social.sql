CREATE TABLE friend_requests (
  id TEXT PRIMARY KEY NOT NULL,
  from_user_id TEXT NOT NULL,
  to_user_id TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'accepted', 'declined')),
  created_at INTEGER NOT NULL,
  responded_at INTEGER
);
CREATE INDEX idx_friend_requests_to_status ON friend_requests(to_user_id, status);
CREATE INDEX idx_friend_requests_from_status ON friend_requests(from_user_id, status);
CREATE UNIQUE INDEX idx_friend_requests_pending_pair
  ON friend_requests(from_user_id, to_user_id)
  WHERE status = 'pending';

CREATE TABLE friendships (
  user_id TEXT NOT NULL,
  friend_id TEXT NOT NULL,
  created_at INTEGER NOT NULL,
  PRIMARY KEY (user_id, friend_id)
);
CREATE INDEX idx_friendships_user ON friendships(user_id, created_at DESC);

CREATE TABLE web_game_hand_results (
  id TEXT PRIMARY KEY NOT NULL,
  user_id TEXT NOT NULL,
  room_code TEXT NOT NULL,
  hand_number INTEGER NOT NULL,
  net INTEGER NOT NULL,
  won INTEGER NOT NULL,
  created_at INTEGER NOT NULL
);
CREATE INDEX idx_web_game_results_user_created
  ON web_game_hand_results(user_id, created_at DESC);
