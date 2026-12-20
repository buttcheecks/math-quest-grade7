import { Database } from 'bun:sqlite';
import { mkdirSync } from 'node:fs';
import { dirname } from 'node:path';

const SCHEMA_V1 = `
CREATE TABLE users (
  id TEXT PRIMARY KEY,
  username TEXT NOT NULL COLLATE NOCASE,
  password_hash TEXT NOT NULL,
  role TEXT NOT NULL DEFAULT 'student' CHECK (role IN ('student', 'teacher', 'owner')),
  avatar TEXT NOT NULL DEFAULT 'ember',
  title TEXT NOT NULL DEFAULT 'apprentice',
  points INTEGER NOT NULL DEFAULT 0 CHECK (points >= 0),
  xp INTEGER NOT NULL DEFAULT 0 CHECK (xp >= 0),
  level INTEGER NOT NULL DEFAULT 1,
  streak INTEGER NOT NULL DEFAULT 0,
  last_practice_date TEXT,
  total_answered INTEGER NOT NULL DEFAULT 0,
  total_correct INTEGER NOT NULL DEFAULT 0,
  wins INTEGER NOT NULL DEFAULT 0,
  losses INTEGER NOT NULL DEFAULT 0,
  is_disabled INTEGER NOT NULL DEFAULT 0,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL,
  UNIQUE (username)
);

CREATE TABLE player_settings (
  user_id TEXT PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
  sound_enabled INTEGER NOT NULL DEFAULT 1 CHECK (sound_enabled IN (0, 1)),
  music_enabled INTEGER NOT NULL DEFAULT 1 CHECK (music_enabled IN (0, 1)),
  reduced_motion INTEGER NOT NULL DEFAULT 0 CHECK (reduced_motion IN (0, 1)),
  show_online INTEGER NOT NULL DEFAULT 1 CHECK (show_online IN (0, 1))
);

CREATE TABLE sessions (
  id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  token_hash TEXT NOT NULL UNIQUE,
  created_at TEXT NOT NULL,
  expires_at TEXT NOT NULL,
  last_seen_at TEXT NOT NULL,
  user_agent TEXT
);
CREATE INDEX idx_sessions_user ON sessions(user_id);
CREATE INDEX idx_sessions_expiry ON sessions(expires_at);

CREATE TABLE recovery_codes (
  id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  code_hash TEXT NOT NULL,
  created_at TEXT NOT NULL,
  used_at TEXT
);
CREATE INDEX idx_recovery_user ON recovery_codes(user_id);

CREATE TABLE point_events (
  id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  amount INTEGER NOT NULL,
  xp_amount INTEGER NOT NULL DEFAULT 0,
  reason TEXT NOT NULL,
  topic TEXT,
  ref_id TEXT,
  idempotency_key TEXT UNIQUE,
  created_at TEXT NOT NULL
);
CREATE INDEX idx_point_events_user_time ON point_events(user_id, created_at);

CREATE TABLE auth_events (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  user_id TEXT,
  username TEXT,
  event TEXT NOT NULL,
  created_at TEXT NOT NULL
);
CREATE INDEX idx_auth_events_time ON auth_events(created_at);
CREATE INDEX idx_auth_events_user ON auth_events(user_id);
`;

const SCHEMA_V2 = `
CREATE TABLE level_progress (
  user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  level_id TEXT NOT NULL,
  best_score INTEGER NOT NULL DEFAULT 0 CHECK (best_score >= 0),
  best_accuracy REAL NOT NULL DEFAULT 0 CHECK (best_accuracy >= 0 AND best_accuracy <= 1),
  stars INTEGER NOT NULL DEFAULT 0 CHECK (stars BETWEEN 0 AND 3),
  attempts INTEGER NOT NULL DEFAULT 0 CHECK (attempts >= 0),
  cleared_at TEXT,
  updated_at TEXT NOT NULL,
  PRIMARY KEY (user_id, level_id)
);
CREATE INDEX idx_level_progress_user ON level_progress(user_id);

CREATE TABLE game_attempts (
  id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  level_id TEXT NOT NULL,
  seed INTEGER NOT NULL,
  status TEXT NOT NULL DEFAULT 'active' CHECK (status IN ('active', 'completed', 'abandoned')),
  questions_json TEXT NOT NULL,
  answers_json TEXT NOT NULL DEFAULT '[]',
  score INTEGER NOT NULL DEFAULT 0 CHECK (score >= 0),
  correct_count INTEGER NOT NULL DEFAULT 0 CHECK (correct_count >= 0),
  question_count INTEGER NOT NULL CHECK (question_count > 0),
  started_at TEXT NOT NULL,
  completed_at TEXT,
  points_awarded INTEGER NOT NULL DEFAULT 0 CHECK (points_awarded >= 0),
  xp_awarded INTEGER NOT NULL DEFAULT 0 CHECK (xp_awarded >= 0)
);
CREATE INDEX idx_game_attempts_user_status ON game_attempts(user_id, status);
CREATE INDEX idx_game_attempts_user_level ON game_attempts(user_id, level_id);
`;

const SCHEMA_V3 = `
CREATE TABLE friendships (
  id TEXT PRIMARY KEY,
  requester_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  addressee_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  status TEXT NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'accepted')),
  created_at TEXT NOT NULL,
  responded_at TEXT,
  CHECK (requester_id <> addressee_id)
);
CREATE UNIQUE INDEX idx_friendships_pair ON friendships(requester_id, addressee_id);
CREATE INDEX idx_friendships_requester ON friendships(requester_id, status);
CREATE INDEX idx_friendships_addressee ON friendships(addressee_id, status);

CREATE TABLE matches (
  id TEXT PRIMARY KEY,
  status TEXT NOT NULL DEFAULT 'active' CHECK (status IN ('active', 'completed', 'abandoned')),
  seed INTEGER NOT NULL,
  questions_json TEXT NOT NULL,
  question_count INTEGER NOT NULL CHECK (question_count > 0),
  started_at TEXT NOT NULL,
  completed_at TEXT,
  winner_id TEXT REFERENCES users(id) ON DELETE SET NULL,
  loser_id TEXT REFERENCES users(id) ON DELETE SET NULL,
  end_reason TEXT,
  created_at TEXT NOT NULL
);
CREATE INDEX idx_matches_status ON matches(status, started_at);
CREATE INDEX idx_matches_completed ON matches(completed_at);

CREATE TABLE match_players (
  match_id TEXT NOT NULL REFERENCES matches(id) ON DELETE CASCADE,
  user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  score INTEGER NOT NULL DEFAULT 0 CHECK (score >= 0),
  correct_count INTEGER NOT NULL DEFAULT 0 CHECK (correct_count >= 0),
  answered_count INTEGER NOT NULL DEFAULT 0 CHECK (answered_count >= 0),
  total_time_ms INTEGER NOT NULL DEFAULT 0 CHECK (total_time_ms >= 0),
  answers_json TEXT NOT NULL DEFAULT '[]',
  result TEXT CHECK (result IS NULL OR result IN ('win', 'loss', 'draw', 'abandoned')),
  points_awarded INTEGER NOT NULL DEFAULT 0 CHECK (points_awarded >= 0),
  xp_awarded INTEGER NOT NULL DEFAULT 0 CHECK (xp_awarded >= 0),
  joined_at TEXT NOT NULL,
  last_seen_at TEXT NOT NULL,
  PRIMARY KEY (match_id, user_id)
);
CREATE INDEX idx_match_players_user ON match_players(user_id, joined_at);
`;

const SCHEMA_V4 = `
UPDATE friendships
SET status = 'accepted', responded_at = COALESCE(responded_at, created_at)
WHERE status = 'pending' AND EXISTS (
  SELECT 1 FROM friendships reciprocal
  WHERE reciprocal.requester_id = friendships.addressee_id
    AND reciprocal.addressee_id = friendships.requester_id
);

DELETE FROM friendships
WHERE id NOT IN (
  SELECT MIN(id) FROM friendships
  GROUP BY MIN(requester_id, addressee_id), MAX(requester_id, addressee_id)
);

DROP INDEX IF EXISTS idx_friendships_pair;
CREATE UNIQUE INDEX idx_friendships_pair
ON friendships(MIN(requester_id, addressee_id), MAX(requester_id, addressee_id));
`;

const SCHEMA_V5 = `
ALTER TABLE player_settings
ADD COLUMN language TEXT NOT NULL DEFAULT 'ar' CHECK (language IN ('ar', 'en'));
`;

// The Grade 7 catalog is being reassigned to the published teaching sequence.
// Existing scores no longer refer to the same lessons, so keep accounts/settings
// but reset play progress rather than attaching old rewards to new curriculum IDs.
const SCHEMA_V6 = `
DELETE FROM game_attempts;
DELETE FROM level_progress;
DELETE FROM matches;
DELETE FROM point_events;
UPDATE users
SET points = 0,
    xp = 0,
    level = 1,
    streak = 0,
    last_practice_date = NULL,
    total_answered = 0,
    total_correct = 0,
    wins = 0,
    losses = 0,
    updated_at = strftime('%Y-%m-%dT%H:%M:%fZ', 'now');
`;

// SQLite cannot alter a CHECK constraint in place. Rebuild only the users table
// with foreign-key enforcement temporarily disabled; all referencing tables
// retain their existing `users` references and every column/value is copied.
const SCHEMA_V7 = `
CREATE TABLE users_role_v7 (
  id TEXT PRIMARY KEY,
  username TEXT NOT NULL COLLATE NOCASE,
  password_hash TEXT NOT NULL,
  role TEXT NOT NULL DEFAULT 'student' CHECK (role IN ('student', 'teacher', 'owner')),
  avatar TEXT NOT NULL DEFAULT 'ember',
  title TEXT NOT NULL DEFAULT 'apprentice',
  points INTEGER NOT NULL DEFAULT 0 CHECK (points >= 0),
  xp INTEGER NOT NULL DEFAULT 0 CHECK (xp >= 0),
  level INTEGER NOT NULL DEFAULT 1,
  streak INTEGER NOT NULL DEFAULT 0,
  last_practice_date TEXT,
  total_answered INTEGER NOT NULL DEFAULT 0,
  total_correct INTEGER NOT NULL DEFAULT 0,
  wins INTEGER NOT NULL DEFAULT 0,
  losses INTEGER NOT NULL DEFAULT 0,
  is_disabled INTEGER NOT NULL DEFAULT 0,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL,
  UNIQUE (username)
);
INSERT INTO users_role_v7 (
  id, username, password_hash, role, avatar, title, points, xp, level, streak,
  last_practice_date, total_answered, total_correct, wins, losses, is_disabled,
  created_at, updated_at
)
SELECT
  id, username, password_hash, role, avatar, title, points, xp, level, streak,
  last_practice_date, total_answered, total_correct, wins, losses, is_disabled,
  created_at, updated_at
FROM users;
DROP TABLE users;
ALTER TABLE users_role_v7 RENAME TO users;
CREATE UNIQUE INDEX idx_users_single_owner ON users(role) WHERE role = 'owner';
`;

const SCHEMA_V8 = `
CREATE TABLE admin_audit_log (
  id TEXT PRIMARY KEY,
  actor_user_id TEXT NOT NULL REFERENCES users(id) ON DELETE RESTRICT,
  affected_user_id TEXT REFERENCES users(id) ON DELETE SET NULL,
  affected_username TEXT NOT NULL,
  action TEXT NOT NULL CHECK (action IN (
    'role_change', 'account_suspend', 'account_ban', 'account_unban',
    'account_remove', 'account_rename', 'account_password_reset',
    'progress_reset', 'score_adjust', 'classroom_transfer'
  )),
  reason TEXT NOT NULL,
  details_json TEXT NOT NULL DEFAULT '{}',
  created_at TEXT NOT NULL
);
CREATE INDEX idx_admin_audit_created ON admin_audit_log(created_at DESC);
CREATE INDEX idx_admin_audit_actor ON admin_audit_log(actor_user_id, created_at DESC);
CREATE INDEX idx_admin_audit_affected ON admin_audit_log(affected_user_id, created_at DESC);
`;

const SCHEMA_V9 = `
CREATE TABLE classrooms (
  id TEXT PRIMARY KEY,
  teacher_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  name TEXT NOT NULL,
  created_at TEXT NOT NULL
);
CREATE INDEX idx_classrooms_teacher ON classrooms(teacher_id, created_at DESC);
CREATE TABLE classroom_students (
  classroom_id TEXT NOT NULL REFERENCES classrooms(id) ON DELETE CASCADE,
  student_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  joined_at TEXT NOT NULL,
  PRIMARY KEY (classroom_id, student_id)
);
CREATE INDEX idx_classroom_students_student ON classroom_students(student_id);
`;

export type AppDatabase = Database;

export function openDatabase(path: string): AppDatabase {
  if (path !== ':memory:') {
    mkdirSync(dirname(path), { recursive: true });
  }
  const db = new Database(path, { create: true });
  db.exec('PRAGMA journal_mode = WAL;');
  db.exec('PRAGMA synchronous = NORMAL;');
  db.exec('PRAGMA foreign_keys = ON;');
  db.exec('PRAGMA busy_timeout = 5000;');
  migrate(db);
  cleanupAfterRestart(db);
  return db;
}

export function cleanupAfterRestart(db: AppDatabase): void {
  const now = new Date().toISOString();
  db.query('DELETE FROM sessions WHERE expires_at < ?').run(now);
  // Live matches are held in memory; a restart cannot resume them.
  db.query("UPDATE matches SET status = 'abandoned', completed_at = ? WHERE status = 'active'").run(now);
}

export function migrate(db: AppDatabase): void {
  const row = db.query('PRAGMA user_version').get() as { user_version?: number } | null;
  const version = Number(row?.user_version ?? 0);
  if (version < 1) {
    db.transaction(() => {
      db.exec(SCHEMA_V1);
      db.exec('PRAGMA user_version = 1;');
    })();
  }
  if (version < 2) {
    db.transaction(() => {
      db.exec(SCHEMA_V2);
      db.exec('PRAGMA user_version = 2;');
    })();
  }
  if (version < 3) {
    db.transaction(() => {
      db.exec(SCHEMA_V3);
      db.exec('PRAGMA user_version = 3;');
    })();
  }
  if (version < 4) {
    db.transaction(() => {
      db.exec(SCHEMA_V4);
      db.exec('PRAGMA user_version = 4;');
    })();
  }
  if (version < 5) {
    db.transaction(() => {
      db.exec(SCHEMA_V5);
      db.exec('PRAGMA user_version = 5;');
    })();
  }
  if (version < 6) {
    db.transaction(() => {
      db.exec(SCHEMA_V6);
      db.exec('PRAGMA user_version = 6;');
    })();
  }
  if (version < 7) {
    db.exec('PRAGMA foreign_keys = OFF;');
    try {
      db.transaction(() => {
        db.exec(SCHEMA_V7);
        const violations = db.query('PRAGMA foreign_key_check').all();
        if (violations.length > 0) {
          throw new Error('Database migration v7 created foreign-key violations');
        }
        db.exec('PRAGMA user_version = 7;');
      })();
    } finally {
      db.exec('PRAGMA foreign_keys = ON;');
    }
  }
  if (version < 8) {
    db.transaction(() => {
      db.exec(SCHEMA_V8);
      db.exec('PRAGMA user_version = 8;');
    })();
  }
  if (version < 9) {
    db.transaction(() => {
      db.exec(SCHEMA_V9);
      db.exec('PRAGMA user_version = 9;');
    })();
  }
}
