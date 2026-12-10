import type { Database } from 'bun:sqlite';
import type { Role } from '../shared/types';
import { HttpError, nowIso } from './http';
import { parseCookies, SESSION_COOKIE, sha256 } from './security';
import { findUserById, type UserRow } from './repositories/users';
import {
  createSession,
  deleteSession,
  findSessionByToken,
  touchSession,
  type SessionRow,
} from './repositories/sessions';

const LAST_SEEN_WRITE_INTERVAL_MS = 5 * 60 * 1000;

export interface AuthContext {
  user: UserRow;
  session: SessionRow;
  token: string;
}

export function getAuth(req: Request, db: Database): AuthContext | null {
  const cookies = parseCookies(req.headers.get('cookie'));
  const token = cookies[SESSION_COOKIE];
  if (!token) return null;

  const found = findSessionByToken(db, token);
  if (!found) return null;
  const { session } = found;
  if (session.expires_at <= nowIso()) {
    db.query('DELETE FROM sessions WHERE id = ?').run(session.id);
    return null;
  }

  const user = findUserById(db, session.user_id);
  if (!user || user.is_disabled === 1) {
    db.query('DELETE FROM sessions WHERE id = ?').run(session.id);
    return null;
  }

  const lastSeen = Date.parse(session.last_seen_at);
  if (!Number.isFinite(lastSeen) || Date.now() - lastSeen > LAST_SEEN_WRITE_INTERVAL_MS) {
    touchSession(db, session.id);
    session.last_seen_at = nowIso();
  }

  return { user, session, token };
}

export function requireAuth(req: Request, db: Database): AuthContext {
  const auth = getAuth(req, db);
  if (!auth) {
    throw new HttpError(401, 'UNAUTHORIZED', 'يرجى تسجيل الدخول للمتابعة.');
  }
  return auth;
}

export function requireRole(req: Request, db: Database, allowedRoles: readonly Role[]): AuthContext {
  const auth = requireAuth(req, db);
  if (!allowedRoles.includes(auth.user.role)) {
    throw new HttpError(403, 'FORBIDDEN', 'ليست لديك صلاحية لتنفيذ هذا الإجراء.');
  }
  return auth;
}

function sanitizeUserAgent(req: Request): string | null {
  const raw = req.headers.get('user-agent');
  return raw ? raw.slice(0, 300) : null;
}

export function startSession(req: Request, db: Database, userId: string, ttlDays: number): { token: string; session: SessionRow } {
  return createSession(db, userId, ttlDays, sanitizeUserAgent(req));
}

export function endSession(db: Database, userId: string, sessionId: string): void {
  deleteSession(db, sessionId, userId);
}

export function rotateSession(
  req: Request,
  db: Database,
  userId: string,
  oldSessionId: string,
  ttlDays: number,
): { token: string; session: SessionRow } {
  deleteSession(db, oldSessionId, userId);
  return startSession(req, db, userId, ttlDays);
}

export function tokenHashFor(token: string): string {
  return sha256(`session:${token}`);
}
