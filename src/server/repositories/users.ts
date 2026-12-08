import type { Database } from 'bun:sqlite';
import { DEFAULT_AVATAR, DEFAULT_TITLE, type AvatarId, type TitleId } from '../../shared/catalog';
import { progressionFromXp } from '../../shared/leveling';
import type { PlayerSettings, PublicUser, Role } from '../../shared/types';
import { nowIso } from '../http';

export interface UserRow {
  id: string;
  username: string;
  password_hash: string;
  role: Role;
  avatar: string;
  title: string;
  points: number;
  xp: number;
  level: number;
  streak: number;
  last_practice_date: string | null;
  total_answered: number;
  total_correct: number;
  wins: number;
  losses: number;
  is_disabled: number;
  created_at: string;
  updated_at: string;
}

export interface SettingsRow {
  user_id: string;
  language: 'ar' | 'en';
  sound_enabled: number;
  music_enabled: number;
  reduced_motion: number;
  show_online: number;
}

export function serializeUser(row: UserRow): PublicUser {
  const progression = progressionFromXp(row.xp);
  return {
    id: row.id,
    username: row.username,
    role: row.role,
    avatar: (row.avatar as AvatarId) ?? DEFAULT_AVATAR,
    title: (row.title as TitleId) ?? DEFAULT_TITLE,
    points: row.points,
    xp: row.xp,
    level: progression.level,
    xpIntoLevel: progression.xpIntoLevel,
    xpForNext: progression.xpForNext,
    progress: progression.progress,
    streak: row.streak,
    totalAnswered: row.total_answered,
    totalCorrect: row.total_correct,
    accuracy: row.total_answered > 0 ? row.total_correct / row.total_answered : null,
    wins: row.wins,
    losses: row.losses,
    createdAt: row.created_at,
  };
}

export function serializeSettings(row: SettingsRow): PlayerSettings {
  return {
    language: row.language,
    soundEnabled: row.sound_enabled === 1,
    musicEnabled: row.music_enabled === 1,
    reducedMotion: row.reduced_motion === 1,
    showOnline: row.show_online === 1,
  };
}

export function findUserByUsername(db: Database, username: string): UserRow | null {
  return (db.query('SELECT * FROM users WHERE username = ? COLLATE NOCASE').get(username.trim()) as UserRow | null) ?? null;
}

export function findUserById(db: Database, id: string): UserRow | null {
  return (db.query('SELECT * FROM users WHERE id = ?').get(id) as UserRow | null) ?? null;
}

export function usernameExists(db: Database, username: string): boolean {
  const row = db.query('SELECT 1 AS found FROM users WHERE username = ? COLLATE NOCASE').get(username.trim()) as
    | { found: number }
    | null;
  return Boolean(row);
}

export function createUser(db: Database, username: string, passwordHash: string): UserRow {
  const id = crypto.randomUUID();
  const now = nowIso();
  db.transaction(() => {
    db.query(
      `INSERT INTO users (id, username, password_hash, role, avatar, title, points, xp, level, streak,
        total_answered, total_correct, wins, losses, created_at, updated_at)
       VALUES (?, ?, ?, 'student', ?, ?, 0, 0, 1, 0, 0, 0, 0, 0, ?, ?)`,
    ).run(id, username.trim(), passwordHash, DEFAULT_AVATAR, DEFAULT_TITLE, now, now);
    db.query('INSERT INTO player_settings (user_id) VALUES (?)').run(id);
  })();
  const created = findUserById(db, id);
  if (!created) throw new Error('Failed to create user');
  return created;
}

export function updateProfile(
  db: Database,
  userId: string,
  updates: { avatar?: string; title?: string },
): UserRow {
  const sets: string[] = [];
  const values: Array<string> = [];
  if (updates.avatar !== undefined) {
    sets.push('avatar = ?');
    values.push(updates.avatar);
  }
  if (updates.title !== undefined) {
    sets.push('title = ?');
    values.push(updates.title);
  }
  if (sets.length === 0) {
    const row = findUserById(db, userId);
    if (!row) throw new Error('User not found');
    return row;
  }
  sets.push('updated_at = ?');
  values.push(nowIso());
  db.query(`UPDATE users SET ${sets.join(', ')} WHERE id = ?`).run(...values, userId);
  const row = findUserById(db, userId);
  if (!row) throw new Error('User not found');
  return row;
}

export function updatePasswordHash(db: Database, userId: string, passwordHash: string): void {
  db.query('UPDATE users SET password_hash = ?, updated_at = ? WHERE id = ?').run(passwordHash, nowIso(), userId);
}

export function getSettings(db: Database, userId: string): SettingsRow {
  let row = db.query('SELECT * FROM player_settings WHERE user_id = ?').get(userId) as SettingsRow | null;
  if (!row) {
    db.query('INSERT INTO player_settings (user_id) VALUES (?)').run(userId);
    row = db.query('SELECT * FROM player_settings WHERE user_id = ?').get(userId) as SettingsRow;
  }
  return row;
}

export function updateSettings(
  db: Database,
  userId: string,
  updates: Partial<PlayerSettings>,
): SettingsRow {
  const current = getSettings(db, userId);
  const next = {
    language: updates.language === undefined ? current.language : updates.language,
    sound_enabled: updates.soundEnabled === undefined ? current.sound_enabled : Number(updates.soundEnabled),
    music_enabled: updates.musicEnabled === undefined ? current.music_enabled : Number(updates.musicEnabled),
    reduced_motion: updates.reducedMotion === undefined ? current.reduced_motion : Number(updates.reducedMotion),
    show_online: updates.showOnline === undefined ? current.show_online : Number(updates.showOnline),
  };
  db.query(
    `UPDATE player_settings
     SET language = ?, sound_enabled = ?, music_enabled = ?, reduced_motion = ?, show_online = ?
     WHERE user_id = ?`,
  ).run(next.language, next.sound_enabled, next.music_enabled, next.reduced_motion, next.show_online, userId);
  return getSettings(db, userId);
}

export function recordAuthEvent(
  db: Database,
  event: string,
  userId: string | null,
  username: string | null,
): void {
  db.query('INSERT INTO auth_events (user_id, username, event, created_at) VALUES (?, ?, ?, ?)').run(
    userId,
    username ? username.slice(0, 40) : null,
    event,
    nowIso(),
  );
}
