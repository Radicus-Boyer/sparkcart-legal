-- SparkCoin database (Cloudflare D1 / SQLite)
-- Amounts are stored in QUARTERS of a coin (4 = 1 SparkCoin) so there is never any float rounding.

CREATE TABLE IF NOT EXISTS users (
  id            INTEGER PRIMARY KEY AUTOINCREMENT,
  google_sub    TEXT NOT NULL UNIQUE,          -- Google account id only. No name, no email, no photo.
  display_name  TEXT,                          -- public YouTube channel name, set when linked
  yt_channel    TEXT UNIQUE,                   -- YouTube channel id, set by the link-code comment
  link_code     TEXT UNIQUE,
  code_expires  INTEGER,
  linked_at     INTEGER,
  balance       INTEGER NOT NULL DEFAULT 0 CHECK (balance >= 0),
  earned        INTEGER NOT NULL DEFAULT 0,
  is_admin      INTEGER NOT NULL DEFAULT 0,
  banned        INTEGER NOT NULL DEFAULT 0,
  created_at    INTEGER NOT NULL
);

CREATE TABLE IF NOT EXISTS sessions (
  token_hash  TEXT PRIMARY KEY,                -- SHA-256 of the cookie value; the raw token is never stored
  user_id     INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  expires_at  INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS sessions_user ON sessions(user_id);

-- Every coin change, ever. UNIQUE(reason, ref) makes crediting the same comment twice impossible.
CREATE TABLE IF NOT EXISTS ledger (
  id          INTEGER PRIMARY KEY AUTOINCREMENT,
  user_id     INTEGER NOT NULL,
  delta       INTEGER NOT NULL,
  reason      TEXT NOT NULL,                   -- comment | link | board | request | refund | grant
  ref         TEXT NOT NULL,
  day         TEXT NOT NULL,                   -- YYYY-MM-DD (UTC), for the daily cap
  created_at  INTEGER NOT NULL,
  UNIQUE (reason, ref)
);
CREATE INDEX IF NOT EXISTS ledger_user_day ON ledger(user_id, reason, day);

-- Comments the scanner has already looked at. The comment text itself is NOT stored, only a hash for duplicate checks.
CREATE TABLE IF NOT EXISTS comments_seen (
  id         TEXT PRIMARY KEY,
  channel    TEXT,
  video      TEXT,
  published  INTEGER,
  text_hash  TEXT,
  credited   INTEGER NOT NULL DEFAULT 0
);
CREATE INDEX IF NOT EXISTS comments_channel_hash ON comments_seen(channel, text_hash);

CREATE TABLE IF NOT EXISTS board_posts (
  id          INTEGER PRIMARY KEY AUTOINCREMENT,
  user_id     INTEGER NOT NULL,
  text        TEXT NOT NULL,
  cost        INTEGER NOT NULL,
  status      TEXT NOT NULL DEFAULT 'pending', -- pending | approved | rejected
  created_at  INTEGER NOT NULL,
  decided_at  INTEGER
);
CREATE INDEX IF NOT EXISTS board_status ON board_posts(status, decided_at);

CREATE TABLE IF NOT EXISTS video_requests (
  id          INTEGER PRIMARY KEY AUTOINCREMENT,
  user_id     INTEGER NOT NULL,
  text        TEXT NOT NULL,
  cost        INTEGER NOT NULL,
  status      TEXT NOT NULL DEFAULT 'pending', -- pending | approved | rejected | done
  created_at  INTEGER NOT NULL,
  decided_at  INTEGER
);
CREATE INDEX IF NOT EXISTS req_status ON video_requests(status);

CREATE TABLE IF NOT EXISTS rl (
  k      TEXT PRIMARY KEY,
  n      INTEGER NOT NULL,
  reset  INTEGER NOT NULL
);

CREATE TABLE IF NOT EXISTS meta (
  k  TEXT PRIMARY KEY,
  v  TEXT
);

-- SparkCoin chat. First message is free, then each message costs coins. Text is filtered before saving.
CREATE TABLE IF NOT EXISTS chat_messages (
  id          INTEGER PRIMARY KEY AUTOINCREMENT,
  user_id     INTEGER NOT NULL,
  text        TEXT NOT NULL,
  paid        INTEGER NOT NULL DEFAULT 0,
  hidden      INTEGER NOT NULL DEFAULT 0,   -- 1 = removed by admin or by reports
  reports     INTEGER NOT NULL DEFAULT 0,
  created_at  INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS chat_visible ON chat_messages(hidden, id);

CREATE TABLE IF NOT EXISTS chat_reports (
  message_id  INTEGER NOT NULL,
  user_id     INTEGER NOT NULL,
  created_at  INTEGER NOT NULL,
  PRIMARY KEY (message_id, user_id)
);

-- Weekly picture board (replaces board_posts). One row per picture; image stored as base64 text.
CREATE TABLE IF NOT EXISTS board_pics (
  id          INTEGER PRIMARY KEY AUTOINCREMENT,
  user_id     INTEGER NOT NULL,
  text        TEXT NOT NULL,       -- the note: how/where they want it placed
  img         TEXT NOT NULL,
  mime        TEXT NOT NULL,
  x           REAL NOT NULL,
  y           REAL NOT NULL,
  w           REAL NOT NULL,
  week        TEXT,                -- Monday date (Toronto) of the week it went live
  cost        INTEGER NOT NULL,
  status      TEXT NOT NULL DEFAULT 'pending',
  created_at  INTEGER NOT NULL,
  decided_at  INTEGER
);
CREATE INDEX IF NOT EXISTS pics_week ON board_pics(status, week, decided_at);
