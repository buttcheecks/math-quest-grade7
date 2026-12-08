import type { Database } from 'bun:sqlite';
import type { AvatarId, TitleId } from '../../shared/catalog';
import { progressionFromXp } from '../../shared/leveling';
import type {
  FriendRelation,
  FriendRequestDirection,
  LeaderboardScope,
  PlayerSummary,
} from '../../shared/social';
import { HttpError, nowIso } from '../http';
import { findUserByUsername } from './users';

interface SummaryRow {
  id: string;
  username: string;
  avatar: string;
  title: string;
  points: number;
  xp: number;
  wins: number;
  losses: number;
}

interface FriendshipRow {
  id: string;
  requester_id: string;
  addressee_id: string;
  status: 'pending' | 'accepted';
  created_at: string;
  responded_at: string | null;
}

interface FriendJoinRow extends SummaryRow {
  friendship_id: string;
  friends_since: string;
}

interface RequestJoinRow extends SummaryRow {
  request_id: string;
  requested_at: string;
}

export function serializeSummary(row: SummaryRow): PlayerSummary {
  return {
    id: row.id,
    username: row.username,
    avatar: (row.avatar as AvatarId) ?? 'ember',
    title: (row.title as TitleId) ?? 'apprentice',
    level: progressionFromXp(row.xp).level,
    points: row.points,
    xp: row.xp,
    wins: row.wins,
    losses: row.losses,
  };
}

const SUMMARY_COLUMNS = 'u.id, u.username, u.avatar, u.title, u.points, u.xp, u.wins, u.losses';

function friendshipRow(db: Database, id: string): FriendshipRow | null {
  return (db.query('SELECT * FROM friendships WHERE id = ?').get(id) as FriendshipRow | null) ?? null;
}

export function relationshipBetween(db: Database, userId: string, otherId: string): FriendRelation {
  const row = db
    .query(
      `SELECT * FROM friendships
       WHERE (requester_id = ? AND addressee_id = ?) OR (requester_id = ? AND addressee_id = ?)
       LIMIT 1`,
    )
    .get(userId, otherId, otherId, userId) as FriendshipRow | null;
  if (!row) return 'none';
  if (row.status === 'accepted') return 'friend';
  return row.requester_id === userId ? 'outgoing' : 'incoming';
}

export function listFriends(db: Database, userId: string): Array<{ user: PlayerSummary; friendsSince: string }> {
  const rows = db
    .query(
      `SELECT f.id AS friendship_id,
              COALESCE(f.responded_at, f.created_at) AS friends_since,
              ${SUMMARY_COLUMNS}
       FROM friendships f
       JOIN users u ON u.id = CASE WHEN f.requester_id = ? THEN f.addressee_id ELSE f.requester_id END
       WHERE f.status = 'accepted' AND (f.requester_id = ? OR f.addressee_id = ?)
       ORDER BY u.username COLLATE NOCASE ASC`,
    )
    .all(userId, userId, userId) as FriendJoinRow[];

  return rows.map((row) => ({
    user: serializeSummary(row),
    friendsSince: row.friends_since,
  }));
}

export function listFriendRequests(db: Database, userId: string): {
  incoming: Array<{ id: string; direction: FriendRequestDirection; user: PlayerSummary; createdAt: string }>;
  outgoing: Array<{ id: string; direction: FriendRequestDirection; user: PlayerSummary; createdAt: string }>;
} {
  const incomingRows = db
    .query(
      `SELECT f.id AS request_id, f.created_at AS requested_at, ${SUMMARY_COLUMNS}
       FROM friendships f JOIN users u ON u.id = f.requester_id
       WHERE f.addressee_id = ? AND f.status = 'pending'
       ORDER BY f.created_at DESC`,
    )
    .all(userId) as RequestJoinRow[];

  const outgoingRows = db
    .query(
      `SELECT f.id AS request_id, f.created_at AS requested_at, ${SUMMARY_COLUMNS}
       FROM friendships f JOIN users u ON u.id = f.addressee_id
       WHERE f.requester_id = ? AND f.status = 'pending'
       ORDER BY f.created_at DESC`,
    )
    .all(userId) as RequestJoinRow[];

  const map = (row: RequestJoinRow, direction: FriendRequestDirection) => ({
    id: row.request_id,
    direction,
    user: serializeSummary(row),
    createdAt: row.requested_at,
  });

  return {
    incoming: incomingRows.map((row) => map(row, 'incoming')),
    outgoing: outgoingRows.map((row) => map(row, 'outgoing')),
  };
}

export function listFriendIds(db: Database, userId: string): string[] {
  const rows = db
    .query(
      `SELECT CASE WHEN requester_id = ? THEN addressee_id ELSE requester_id END AS friend_id
       FROM friendships
       WHERE status = 'accepted' AND (requester_id = ? OR addressee_id = ?)`,
    )
    .all(userId, userId, userId) as Array<{ friend_id: string }>;
  return rows.map((row) => row.friend_id);
}

export interface SearchRow extends SummaryRow {
  relation: FriendRelation;
}

function escapeLike(value: string): string {
  return value.replace(/[\\%_]/g, (character) => `\\${character}`);
}

export function searchUsers(db: Database, userId: string, query: string): SearchRow[] {
  const trimmed = query.trim();
  if (!trimmed) return [];
  const rows = db
    .query(
      `SELECT ${SUMMARY_COLUMNS}
       FROM users u
       WHERE u.is_disabled = 0 AND u.id <> ? AND u.username LIKE ? ESCAPE '\\'
       ORDER BY u.username COLLATE NOCASE ASC
       LIMIT 10`,
    )
    .all(userId, `%${escapeLike(trimmed)}%`) as SummaryRow[];

  return rows.map((row) => ({
    ...row,
    relation: relationshipBetween(db, userId, row.id),
  }));
}

export interface FriendRequestOutcome {
  status: 'pending' | 'accepted';
  friendshipId: string;
}

export function sendFriendRequest(db: Database, userId: string, username: string): FriendRequestOutcome {
  const target = findUserByUsername(db, username);
  if (!target || target.is_disabled === 1) {
    throw new HttpError(404, 'USER_NOT_FOUND', 'لا يوجد لاعب بهذا الاسم.');
  }
  if (target.id === userId) {
    throw new HttpError(400, 'FRIEND_SELF', 'لا يمكنك إرسال طلب صداقة لنفسك.');
  }

  const existing = db
    .query(
      `SELECT * FROM friendships
       WHERE (requester_id = ? AND addressee_id = ?) OR (requester_id = ? AND addressee_id = ?)`,
    )
    .get(userId, target.id, target.id, userId) as FriendshipRow | null;

  if (existing) {
    if (existing.status === 'accepted') {
      throw new HttpError(409, 'ALREADY_FRIENDS', 'أنتما صديقان بالفعل.');
    }
    if (existing.requester_id === userId) {
      throw new HttpError(409, 'REQUEST_ALREADY_SENT', 'أرسلت طلبًا بالفعل، بانتظار الموافقة.');
    }
    // The other player had already sent a request: accept it instead of creating a second one.
    db.query("UPDATE friendships SET status = 'accepted', responded_at = ? WHERE id = ?").run(
      nowIso(),
      existing.id,
    );
    return { status: 'accepted', friendshipId: existing.id };
  }

  const id = crypto.randomUUID();
  db.query(
    `INSERT INTO friendships (id, requester_id, addressee_id, status, created_at)
     VALUES (?, ?, ?, 'pending', ?)`,
  ).run(id, userId, target.id, nowIso());
  return { status: 'pending', friendshipId: id };
}

export function respondToFriendRequest(
  db: Database,
  userId: string,
  requestId: string,
  accept: boolean,
): { friendUserId: string } {
  const row = friendshipRow(db, requestId);
  if (!row || row.addressee_id !== userId || row.status !== 'pending') {
    throw new HttpError(404, 'REQUEST_NOT_FOUND', 'طلب الصداقة هذا غير موجود.');
  }
  if (accept) {
    db.query("UPDATE friendships SET status = 'accepted', responded_at = ? WHERE id = ?").run(
      nowIso(),
      requestId,
    );
  } else {
    db.query('DELETE FROM friendships WHERE id = ?').run(requestId);
  }
  return { friendUserId: row.requester_id };
}

export function removeFriend(db: Database, userId: string, friendId: string): void {
  const result = db
    .query(
      `DELETE FROM friendships
       WHERE status = 'accepted'
         AND ((requester_id = ? AND addressee_id = ?) OR (requester_id = ? AND addressee_id = ?))`,
    )
    .run(userId, friendId, friendId, userId);
  if (result.changes === 0) {
    throw new HttpError(404, 'FRIEND_NOT_FOUND', 'هذا اللاعب ليس في قائمة أصدقائك.');
  }
}

export interface LeaderboardRow {
  summary: PlayerSummary;
  rank: number;
}

function sortSummaries(rows: SummaryRow[]): SummaryRow[] {
  return rows.sort((left, right) => {
    if (right.points !== left.points) return right.points - left.points;
    if (right.xp !== left.xp) return right.xp - left.xp;
    return left.username.localeCompare(right.username, 'ar');
  });
}

function rankRows(rows: SummaryRow[]): LeaderboardRow[] {
  return rows.map((row, index) => ({ summary: serializeSummary(row), rank: index + 1 }));
}

export function globalLeaderboard(
  db: Database,
  userId: string,
  limit: number,
): { rows: LeaderboardRow[]; me: LeaderboardRow | null; totalPlayers: number } {
  const rows = db
    .query(
      `SELECT ${SUMMARY_COLUMNS}
       FROM users u
       WHERE u.is_disabled = 0
       ORDER BY u.points DESC, u.xp DESC, u.username COLLATE NOCASE ASC
       LIMIT ?`,
    )
    .all(limit) as SummaryRow[];

  const meRow = db.query(`SELECT ${SUMMARY_COLUMNS} FROM users u WHERE u.id = ?`).get(userId) as
    | SummaryRow
    | null;

  let meRank = 0;
  if (meRow) {
    const better = db
      .query(
        `SELECT COUNT(*) AS count FROM users
         WHERE is_disabled = 0 AND (
           points > ? OR
           (points = ? AND xp > ?) OR
           (points = ? AND xp = ? AND username COLLATE NOCASE < ?)
         )`,
      )
      .get(meRow.points, meRow.points, meRow.xp, meRow.points, meRow.xp, meRow.username) as {
      count: number;
    };
    meRank = better.count + 1;
  }

  const totalPlayers = (
    db.query('SELECT COUNT(*) AS count FROM users WHERE is_disabled = 0').get() as { count: number }
  ).count;

  return {
    rows: rankRows(rows),
    me: meRow ? { summary: serializeSummary(meRow), rank: meRank } : null,
    totalPlayers,
  };
}

export function friendsLeaderboard(
  db: Database,
  userId: string,
  limit: number,
): { rows: LeaderboardRow[]; me: LeaderboardRow | null; totalPlayers: number } {
  const ids = [userId, ...listFriendIds(db, userId)];
  const placeholders = ids.map(() => '?').join(',');
  const rows = db
    .query(
      `SELECT ${SUMMARY_COLUMNS} FROM users u
       WHERE u.is_disabled = 0 AND u.id IN (${placeholders})`,
    )
    .all(...ids) as SummaryRow[];

  const sorted = sortSummaries(rows);
  const ranked = rankRows(sorted.slice(0, limit));
  const meEntry = ranked.find((entry) => entry.summary.id === userId);
  const meRank = sorted.findIndex((row) => row.id === userId) + 1;
  const meSummary = sorted.find((row) => row.id === userId);

  return {
    rows: ranked,
    me:
      meEntry ??
      (meSummary
        ? { summary: serializeSummary(meSummary), rank: meRank }
        : null),
    totalPlayers: ids.length,
  };
}

export function leaderboard(
  db: Database,
  userId: string,
  scope: LeaderboardScope,
  limit: number,
): { rows: LeaderboardRow[]; me: LeaderboardRow | null; totalPlayers: number } {
  return scope === 'friends'
    ? friendsLeaderboard(db, userId, limit)
    : globalLeaderboard(db, userId, limit);
}
