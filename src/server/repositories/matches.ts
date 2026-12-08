import type { Database } from 'bun:sqlite';
import { progressionFromXp } from '../../shared/leveling';
import type {
  AvatarId,
  TitleId,
} from '../../shared/catalog';
import type {
  MatchEndReason,
  MatchHistoryEntry,
  MatchOutcome,
  MatchPlayerResult,
} from '../../shared/social';
import type { GeneratedQuestion } from '../game/questions';
import { nowIso } from '../http';
import { findUserById } from './users';

interface MatchRow {
  id: string;
  status: 'active' | 'completed' | 'abandoned';
  seed: number;
  questions_json: string;
  question_count: number;
  started_at: string;
  completed_at: string | null;
  winner_id: string | null;
  loser_id: string | null;
  end_reason: string | null;
  created_at: string;
}

export interface MatchFinishPlayer {
  userId: string;
  score: number;
  correctCount: number;
  answeredCount: number;
  totalTimeMs: number;
  outcome: MatchOutcome;
  pointsAwarded: number;
  xpAwarded: number;
}

export function createMatchRecord(
  db: Database,
  userIds: [string, string],
  seed: number,
  questions: GeneratedQuestion[],
): string {
  const id = crypto.randomUUID();
  const now = nowIso();
  db.transaction(() => {
    db.query(
      `INSERT INTO matches (id, status, seed, questions_json, question_count, started_at, created_at)
       VALUES (?, 'active', ?, ?, ?, ?, ?)`,
    ).run(id, seed, JSON.stringify(questions), questions.length, now, now);
    for (const userId of userIds) {
      db.query(
        `INSERT INTO match_players (match_id, user_id, joined_at, last_seen_at)
         VALUES (?, ?, ?, ?)`,
      ).run(id, userId, now, now);
    }
  })();
  return id;
}

export function recordMatchAnswer(
  db: Database,
  matchId: string,
  userId: string,
  answersJson: string,
  score: number,
  correctCount: number,
  answeredCount: number,
  totalTimeMs: number,
): void {
  db.query(
    `UPDATE match_players
     SET answers_json = ?, score = ?, correct_count = ?, answered_count = ?, total_time_ms = ?, last_seen_at = ?
     WHERE match_id = ? AND user_id = ?`,
  ).run(answersJson, score, correctCount, answeredCount, totalTimeMs, nowIso(), matchId, userId);
}

/** Count rewarded matches started today (UTC), used for the daily reward cap. */
export function countMatchRewardsToday(db: Database, userId: string): number {
  const startOfDay = `${new Date().toISOString().slice(0, 10)}T00:00:00.000Z`;
  const row = db
    .query(
      `SELECT COUNT(*) AS count FROM point_events
       WHERE user_id = ? AND reason IN ('match_win', 'match_draw', 'match_loss') AND created_at >= ?`,
    )
    .get(userId, startOfDay) as { count: number };
  return row.count;
}

export function finalizeMatch(
  db: Database,
  input: {
    matchId: string;
    reason: MatchEndReason;
    winnerId: string | null;
    loserId: string | null;
    players: MatchFinishPlayer[];
  },
): boolean {
  return db.transaction(() => {
    const now = nowIso();
    const updated = db
      .query(
        `UPDATE matches
         SET status = 'completed', completed_at = ?, winner_id = ?, loser_id = ?, end_reason = ?
         WHERE id = ? AND status = 'active'`,
      )
      .run(now, input.winnerId, input.loserId, input.reason, input.matchId);
    if (updated.changes === 0) return false;

    for (const player of input.players) {
      db.query(
        `UPDATE match_players
         SET score = ?, correct_count = ?, answered_count = ?, total_time_ms = ?,
             result = ?, points_awarded = ?, xp_awarded = ?, last_seen_at = ?
         WHERE match_id = ? AND user_id = ?`,
      ).run(
        player.score,
        player.correctCount,
        player.answeredCount,
        player.totalTimeMs,
        player.outcome,
        player.pointsAwarded,
        player.xpAwarded,
        now,
        input.matchId,
        player.userId,
      );

      if (player.outcome === 'win') {
        db.query('UPDATE users SET wins = wins + 1, updated_at = ? WHERE id = ?').run(now, player.userId);
      } else if (player.outcome === 'loss') {
        db.query('UPDATE users SET losses = losses + 1, updated_at = ? WHERE id = ?').run(now, player.userId);
      }

      if (player.pointsAwarded > 0 || player.xpAwarded > 0) {
        db.query(
          `UPDATE users SET points = points + ?, xp = xp + ?, updated_at = ? WHERE id = ?`,
        ).run(player.pointsAwarded, player.xpAwarded, now, player.userId);
        db.query(
          `INSERT OR IGNORE INTO point_events
             (id, user_id, amount, xp_amount, reason, topic, ref_id, idempotency_key, created_at)
           VALUES (?, ?, ?, ?, ?, NULL, ?, ?, ?)`,
        ).run(
          crypto.randomUUID(),
          player.userId,
          player.pointsAwarded,
          player.xpAwarded,
          `match_${player.outcome}`,
          input.matchId,
          `match:${input.matchId}:${player.userId}`,
          now,
        );
      }
    }
    return true;
  })();
}

export function abandonMatch(db: Database, matchId: string): void {
  db.query("UPDATE matches SET status = 'abandoned', completed_at = ? WHERE id = ? AND status = 'active'").run(
    nowIso(),
    matchId,
  );
}

export function getMatch(db: Database, matchId: string): MatchRow | null {
  return (db.query('SELECT * FROM matches WHERE id = ?').get(matchId) as MatchRow | null) ?? null;
}

interface HistoryRow {
  id: string;
  end_reason: string | null;
  completed_at: string;
  score: number;
  correct_count: number;
  answered_count: number;
  total_time_ms: number;
  result: 'win' | 'loss' | 'draw' | 'abandoned' | null;
  points_awarded: number;
  xp_awarded: number;
  opp_id: string;
  opp_score: number;
  opp_correct: number;
  opp_answered: number;
  opp_time: number;
  opp_username: string;
  opp_avatar: string;
  opp_title: string;
  opp_xp: number;
}

export function matchHistory(db: Database, userId: string, limit = 20): MatchHistoryEntry[] {
  const me = findUserById(db, userId);
  if (!me) return [];
  const meResult: Omit<MatchPlayerResult, 'score' | 'correctCount' | 'answeredCount' | 'totalTimeMs'> = {
    userId: me.id,
    username: me.username,
    avatar: (me.avatar as AvatarId) ?? 'ember',
    title: (me.title as TitleId) ?? 'apprentice',
    level: progressionFromXp(me.xp).level,
  };

  const rows = db
    .query(
      `SELECT m.id, m.end_reason, m.completed_at,
              p.score, p.correct_count, p.answered_count, p.total_time_ms, p.result,
              p.points_awarded, p.xp_awarded,
              o.user_id AS opp_id, o.score AS opp_score, o.correct_count AS opp_correct,
              o.answered_count AS opp_answered, o.total_time_ms AS opp_time,
              u.username AS opp_username, u.avatar AS opp_avatar, u.title AS opp_title, u.xp AS opp_xp
       FROM matches m
       JOIN match_players p ON p.match_id = m.id AND p.user_id = ?
       JOIN match_players o ON o.match_id = m.id AND o.user_id <> ?
       JOIN users u ON u.id = o.user_id
       WHERE m.status = 'completed' AND p.result IS NOT NULL AND m.completed_at IS NOT NULL
       ORDER BY m.completed_at DESC
       LIMIT ?`,
    )
    .all(userId, userId, limit) as HistoryRow[];

  return rows.map((row) => ({
    id: row.id,
    outcome: (row.result ?? 'draw') as MatchOutcome,
    reason: (row.end_reason ?? 'score') as MatchEndReason,
    you: {
      ...meResult,
      score: row.score,
      correctCount: row.correct_count,
      answeredCount: row.answered_count,
      totalTimeMs: row.total_time_ms,
    },
    opponent: {
      userId: row.opp_id,
      username: row.opp_username,
      avatar: (row.opp_avatar as AvatarId) ?? 'ember',
      title: (row.opp_title as TitleId) ?? 'apprentice',
      level: progressionFromXp(row.opp_xp).level,
      score: row.opp_score,
      correctCount: row.opp_correct,
      answeredCount: row.opp_answered,
      totalTimeMs: row.opp_time,
    },
    endedAt: row.completed_at,
    pointsAwarded: row.points_awarded,
    xpAwarded: row.xp_awarded,
  }));
}
