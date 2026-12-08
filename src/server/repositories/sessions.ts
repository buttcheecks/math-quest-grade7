import type { Database } from 'bun:sqlite';
import type { SessionInfo } from '../../shared/types';
import { nowIso } from '../http';
import { createSessionToken, sha256 } from '../security';

export interface SessionRow {
  id: string;
  user_id: string;
  token_hash: string;
  created_at: string;
  expires_at: string;
  last_seen_at: string;
  user_agent: string | null;
}

export interface AuthSession {
  session: SessionRow;
  tokenHash: string;
}

export function createSession(
  db: Database,
  userId: string,
  ttlDays: number,
  userAgent: string | null,
): { session: SessionRow; token: string } {
  const { token, tokenHash } = createSessionToken();
  const now = new Date();
  const id = crypto.randomUUID();
  const expires = new Date(now.getTime() + ttlDays * 24 * 60 * 60 * 1000);
  db.query(
    'INSERT INTO sessions (id, user_id, token_hash, created_at, expires_at, last_seen_at, user_agent) VALUES (?, ?, ?, ?, ?, ?, ?)',
  ).run(id, userId, tokenHash, now.toISOString(), expires.toISOString(), now.toISOString(), userAgent);
  const session = db.query('SELECT * FROM sessions WHERE id = ?').get(id) as SessionRow;
  return { session, token };
}

export function findSessionByToken(db: Database, token: string): AuthSession | null {
  const tokenHash = sha256(`session:${token}`);
  const session = db.query('SELECT * FROM sessions WHERE token_hash = ?').get(tokenHash) as SessionRow | null;
  if (!session) return null;
  return { session, tokenHash };
}

export function touchSession(db: Database, sessionId: string): void {
  db.query('UPDATE sessions SET last_seen_at = ? WHERE id = ?').run(nowIso(), sessionId);
}

export function deleteSession(db: Database, sessionId: string, userId: string): boolean {
  const result = db.query('DELETE FROM sessions WHERE id = ? AND user_id = ?').run(sessionId, userId);
  return result.changes > 0;
}

export function deleteAllSessions(db: Database, userId: string): void {
  db.query('DELETE FROM sessions WHERE user_id = ?').run(userId);
}

export function deleteOtherSessions(db: Database, userId: string, keepSessionId: string): void {
  db.query('DELETE FROM sessions WHERE user_id = ? AND id != ?').run(userId, keepSessionId);
}

export function listSessions(db: Database, userId: string, currentSessionId: string): SessionInfo[] {
  const rows = db
    .query('SELECT * FROM sessions WHERE user_id = ? AND expires_at > ? ORDER BY last_seen_at DESC')
    .all(userId, nowIso()) as SessionRow[];
  return rows.map((row) => ({
    id: row.id,
    createdAt: row.created_at,
    lastSeenAt: row.last_seen_at,
    userAgent: row.user_agent,
    current: row.id === currentSessionId,
  }));
}

export function countActiveSessions(db: Database, userId: string): number {
  const row = db
    .query('SELECT COUNT(*) AS count FROM sessions WHERE user_id = ? AND expires_at > ?')
    .get(userId, nowIso()) as { count: number };
  return row.count;
}
