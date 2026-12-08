import type { Database } from 'bun:sqlite';
import {
  LEVEL_SEQUENCE,
  MAX_STARS,
  TOTAL_LEVELS,
  getLevel,
  getWorld,
  isLevelCleared,
  levelPosition,
  nextLevel,
  starsFor,
  worldOfLevel,
  type AnsweredQuestion,
  type AttemptView,
  type FinishResult,
  type LevelView,
  type PublicQuestion,
  type WorldsResponse,
} from '../../shared/game';
import type { PublicUser } from '../../shared/types';
import { buildLevelQuestions, createSeed, type GeneratedQuestion } from '../game/questions';
import { answersMatch } from '../game/answers';
import { HttpError, nowIso } from '../http';
import { findUserById, serializeUser, type UserRow } from './users';

interface ProgressRow {
  user_id: string;
  level_id: string;
  best_score: number;
  best_accuracy: number;
  stars: number;
  attempts: number;
  cleared_at: string | null;
  updated_at: string;
}

interface AttemptRow {
  id: string;
  user_id: string;
  level_id: string;
  seed: number;
  status: 'active' | 'completed' | 'abandoned';
  questions_json: string;
  answers_json: string;
  score: number;
  correct_count: number;
  question_count: number;
  started_at: string;
  completed_at: string | null;
  points_awarded: number;
  xp_awarded: number;
}

interface StoredAnswer extends AnsweredQuestion {
  answeredAt: string;
}

function parseJson<T>(raw: string, fallback: T): T {
  try {
    return JSON.parse(raw) as T;
  } catch {
    return fallback;
  }
}

function readProgress(db: Database, userId: string): Map<string, ProgressRow> {
  const rows = db.query('SELECT * FROM level_progress WHERE user_id = ?').all(userId) as ProgressRow[];
  return new Map(rows.map((row) => [row.level_id, row]));
}

function progressFor(db: Database, userId: string, levelId: string): ProgressRow | null {
  return (
    (db
      .query('SELECT * FROM level_progress WHERE user_id = ? AND level_id = ?')
      .get(userId, levelId) as ProgressRow | null) ?? null
  );
}

function isLevelUnlocked(db: Database, userId: string, levelId: string): boolean {
  const position = levelPosition(levelId);
  if (position < 0) return false;
  if (position === 0) return true;
  const previous = LEVEL_SEQUENCE[position - 1];
  if (!previous) return false;
  const row = progressFor(db, userId, previous.id);
  return Boolean(row?.cleared_at);
}

export function buildWorldsResponse(db: Database, userId: string): WorldsResponse {
  const progress = readProgress(db, userId);
  let nextUnlocked = true;
  let totalStars = 0;
  let clearedLevels = 0;
  let currentLevelId: string | null = null;

  const worlds = LEVEL_SEQUENCE.reduce<WorldsResponse['worlds']>((list, level) => {
    const world = getWorld(level.id.split('-')[0] ?? '');
    if (!world) return list;
    let view = list.find((item) => item.id === world.id);
    if (!view) {
      view = {
        id: world.id,
        index: world.index,
        numeral: world.numeral,
        name: world.name,
        summary: world.summary,
        topic: world.topic,
        period: world.period,
        planHours: world.planHours,
        accent: world.accent,
        unlocked: false,
        cleared: true,
        stars: 0,
        maxStars: world.levels.length * 3,
        levels: [],
      };
      list.push(view);
    }

    const row = progress.get(level.id);
    const stars = Math.max(0, Math.min(3, row?.stars ?? 0));
    const cleared = Boolean(row?.cleared_at);
    const unlocked = nextUnlocked;
    totalStars += stars;
    if (cleared) clearedLevels += 1;
    else if (unlocked && !currentLevelId) currentLevelId = level.id;

    const levelView: LevelView = {
      id: level.id,
      index: level.index,
      name: level.name,
      blurb: level.blurb,
      topic: level.topic,
      difficulty: level.difficulty,
      capstone: level.capstone,
      questionCount: level.questionCount,
      unlocked,
      cleared,
      stars,
      bestScore: row?.best_score ?? 0,
      bestAccuracy: row?.best_accuracy ?? 0,
      attempts: row?.attempts ?? 0,
    };
    view.levels.push(levelView);
    view.unlocked = view.unlocked || unlocked;
    view.cleared = view.cleared && cleared;
    view.stars += stars;
    nextUnlocked = cleared;
    return list;
  }, []);

  return {
    worlds,
    totalStars,
    maxStars: MAX_STARS,
    clearedLevels,
    totalLevels: TOTAL_LEVELS,
    currentLevelId,
  };
}

function publicQuestion(question: GeneratedQuestion): PublicQuestion {
  return {
    key: question.key,
    index: question.index,
    total: question.total,
    prompt: question.prompt,
    kind: question.kind,
    options: question.options,
    points: question.points,
    topic: question.topic,
    difficulty: question.difficulty,
  };
}

function attemptLevelInfo(levelId: string) {
  const level = getLevel(levelId);
  if (!level) return null;
  const world = worldOfLevel(level);
  return {
    level,
    world,
    info: {
      id: level.id,
      name: level.name,
      worldId: world.id,
      worldName: world.name,
      worldNumeral: world.numeral,
      accent: world.accent,
      capstone: level.capstone,
      questionCount: level.questionCount,
    },
  };
}

function attemptView(row: AttemptRow): AttemptView {
  const level = attemptLevelInfo(row.level_id);
  if (!level) throw new HttpError(404, 'LEVEL_NOT_FOUND', 'هذا المستوى غير موجود.');
  const questions = parseJson<GeneratedQuestion[]>(row.questions_json, []);
  const answered = parseJson<StoredAnswer[]>(row.answers_json, []);
  return {
    id: row.id,
    level: level.info,
    status: row.status === 'completed' ? 'completed' : 'active',
    questions: questions.map(publicQuestion),
    answered,
    score: row.score,
    correctCount: row.correct_count,
    startedAt: row.started_at,
  };
}

function readAttempt(db: Database, userId: string, attemptId: string): AttemptRow {
  const row = db
    .query('SELECT * FROM game_attempts WHERE id = ? AND user_id = ?')
    .get(attemptId, userId) as AttemptRow | null;
  if (!row || row.status === 'abandoned') {
    throw new HttpError(404, 'ATTEMPT_NOT_FOUND', 'هذه المحاولة غير موجودة.');
  }
  return row;
}

export function getAttempt(db: Database, userId: string, attemptId: string): AttemptView {
  return attemptView(readAttempt(db, userId, attemptId));
}

export function startAttempt(db: Database, userId: string, levelId: string): AttemptView {
  const level = getLevel(levelId);
  if (!level) throw new HttpError(404, 'LEVEL_NOT_FOUND', 'هذا المستوى غير موجود.');
  if (!isLevelUnlocked(db, userId, levelId)) {
    throw new HttpError(403, 'LEVEL_LOCKED', 'أكمل المستوى السابق أولًا لفتح هذا المستوى.');
  }

  const seed = createSeed();
  const questions = buildLevelQuestions(level, seed);
  const now = nowIso();
  const id = crypto.randomUUID();

  db.transaction(() => {
    db.query(
      "UPDATE game_attempts SET status = 'abandoned' WHERE user_id = ? AND level_id = ? AND status = 'active'",
    ).run(userId, levelId);
    db.query(
      `INSERT INTO game_attempts
        (id, user_id, level_id, seed, status, questions_json, answers_json, score, correct_count,
         question_count, started_at)
       VALUES (?, ?, ?, ?, 'active', ?, '[]', 0, 0, ?, ?)`,
    ).run(id, userId, levelId, seed, JSON.stringify(questions), questions.length, now);
    db.query(
      `INSERT INTO level_progress (user_id, level_id, best_score, best_accuracy, stars, attempts, cleared_at, updated_at)
       VALUES (?, ?, 0, 0, 0, 1, NULL, ?)
       ON CONFLICT(user_id, level_id) DO UPDATE SET attempts = attempts + 1, updated_at = excluded.updated_at`,
    ).run(userId, levelId, now);
  })();

  const row = db.query('SELECT * FROM game_attempts WHERE id = ?').get(id) as AttemptRow;
  return attemptView(row);
}

export interface AnswerOutcome {
  result: AnsweredQuestion;
  score: number;
  correctCount: number;
  answeredCount: number;
  total: number;
}

export function submitAnswer(
  db: Database,
  userId: string,
  attemptId: string,
  questionKey: string,
  rawAnswer: string,
): AnswerOutcome {
  return db.transaction(() => {
    const row = readAttempt(db, userId, attemptId);
    if (row.status !== 'active') {
      throw new HttpError(409, 'ATTEMPT_COMPLETE', 'انتهت هذه المحاولة بالفعل.');
    }
    const questions = parseJson<GeneratedQuestion[]>(row.questions_json, []);
    const question = questions.find((item) => item.key === questionKey);
    if (!question) throw new HttpError(404, 'QUESTION_NOT_FOUND', 'هذا السؤال غير موجود.');
    const answers = parseJson<StoredAnswer[]>(row.answers_json, []);
    if (answers.some((item) => item.key === questionKey)) {
      throw new HttpError(409, 'ALREADY_ANSWERED', 'تمت الإجابة عن هذا السؤال بالفعل.');
    }

    const answer = rawAnswer.trim().slice(0, 80);
    const correct = answersMatch(question.answer, answer);
    const stored: StoredAnswer = {
      key: question.key,
      answer,
      correct,
      correctAnswer: question.answer,
      explanation: question.explanation,
      pointsEarned: correct ? question.points : 0,
      answeredAt: nowIso(),
    };
    answers.push(stored);
    const score = row.score + stored.pointsEarned;
    const correctCount = row.correct_count + (correct ? 1 : 0);

    db.query('UPDATE game_attempts SET answers_json = ?, score = ?, correct_count = ? WHERE id = ?').run(
      JSON.stringify(answers),
      score,
      correctCount,
      attemptId,
    );
    db.query(
      'UPDATE users SET total_answered = total_answered + 1, total_correct = total_correct + ?, updated_at = ? WHERE id = ?',
    ).run(correct ? 1 : 0, nowIso(), userId);

    return {
      result: {
        key: stored.key,
        answer: stored.answer,
        correct: stored.correct,
        correctAnswer: stored.correctAnswer,
        explanation: stored.explanation,
        pointsEarned: stored.pointsEarned,
      },
      score,
      correctCount,
      answeredCount: answers.length,
      total: row.question_count,
    };
  })();
}

function todayIso(): string {
  return new Date().toISOString().slice(0, 10);
}

function yesterdayIso(): string {
  return new Date(Date.now() - 24 * 60 * 60 * 1000).toISOString().slice(0, 10);
}

function nextStreak(user: UserRow): { streak: number; date: string } {
  const today = todayIso();
  if (user.last_practice_date === today) return { streak: user.streak, date: today };
  if (user.last_practice_date === yesterdayIso()) return { streak: user.streak + 1, date: today };
  return { streak: 1, date: today };
}

export function finishAttempt(db: Database, userId: string, attemptId: string): FinishResult {
  return db.transaction(() => {
    const row = readAttempt(db, userId, attemptId);
    if (row.status !== 'active') {
      throw new HttpError(409, 'ATTEMPT_COMPLETE', 'انتهت هذه المحاولة بالفعل.');
    }
    const level = getLevel(row.level_id);
    if (!level) throw new HttpError(404, 'LEVEL_NOT_FOUND', 'هذا المستوى غير موجود.');
    const world = worldOfLevel(level);
    const answers = parseJson<StoredAnswer[]>(row.answers_json, []);
    const correct = answers.filter((item) => item.correct).length;
    const total = row.question_count;
    const accuracy = total > 0 ? correct / total : 0;
    const stars = starsFor(correct, total);
    const cleared = isLevelCleared(correct, total);
    const previous = progressFor(db, userId, level.id);
    const previousBest = previous?.best_score ?? 0;
    const firstClear = cleared && !previous?.cleared_at;
    const capstoneBonus = level.capstone && firstClear;
    const bonus = firstClear ? 10 + (capstoneBonus ? 25 : 0) : 0;
    const pointsAwarded = row.score + bonus;
    const xpAwarded = row.score + bonus;
    const now = nowIso();

    const bestScore = Math.max(previousBest, row.score);
    const bestAccuracy = Math.max(previous?.best_accuracy ?? 0, accuracy);
    const bestStars = Math.max(previous?.stars ?? 0, stars);
    const clearedAt = previous?.cleared_at ?? (cleared ? now : null);

    db.query(
      `INSERT INTO level_progress
        (user_id, level_id, best_score, best_accuracy, stars, attempts, cleared_at, updated_at)
       VALUES (?, ?, ?, ?, ?, 0, ?, ?)
       ON CONFLICT(user_id, level_id) DO UPDATE SET
         best_score = excluded.best_score,
         best_accuracy = excluded.best_accuracy,
         stars = excluded.stars,
         cleared_at = COALESCE(level_progress.cleared_at, excluded.cleared_at),
         updated_at = excluded.updated_at`,
    ).run(userId, level.id, bestScore, bestAccuracy, bestStars, clearedAt, now);

    const before = findUserById(db, userId);
    if (!before) throw new HttpError(404, 'NOT_FOUND', 'الحساب غير موجود.');
    const streak = nextStreak(before);
    db.query(
      `UPDATE users SET
        points = points + ?,
        xp = xp + ?,
        streak = ?,
        last_practice_date = ?,
        updated_at = ?
       WHERE id = ?`,
    ).run(pointsAwarded, xpAwarded, streak.streak, streak.date, now, userId);

    db.query(
      `INSERT INTO point_events (id, user_id, amount, xp_amount, reason, topic, ref_id, idempotency_key, created_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    ).run(
      crypto.randomUUID(),
      userId,
      pointsAwarded,
      xpAwarded,
      firstClear ? 'level_clear' : 'level_replay',
      level.topic,
      attemptId,
      `attempt:${attemptId}`,
      now,
    );

    db.query(
      `UPDATE game_attempts
       SET status = 'completed', completed_at = ?, points_awarded = ?, xp_awarded = ?
       WHERE id = ?`,
    ).run(now, pointsAwarded, xpAwarded, attemptId);

    const upcoming = nextLevel(level.id);
    const unlockedNextLevelId = firstClear && upcoming ? upcoming.id : null;
    const unlockedNextWorldId =
      firstClear && upcoming && upcoming.id.split('-')[0] !== world.id ? upcoming.id.split('-')[0] ?? null : null;

    const updated = findUserById(db, userId);
    if (!updated) throw new HttpError(404, 'NOT_FOUND', 'الحساب غير موجود.');
    const user: PublicUser = serializeUser(updated);

    return {
      attemptId,
      levelId: level.id,
      levelName: level.name,
      worldId: world.id,
      worldName: world.name,
      capstone: level.capstone,
      total,
      correct,
      accuracy,
      stars,
      score: row.score,
      bestScore,
      previousBest,
      isNewBest: row.score > previousBest,
      pointsAwarded,
      xpAwarded,
      firstClear,
      capstoneBonus,
      unlockedNextLevelId,
      unlockedNextWorldId,
      user,
    };
  })();
}
