import { Database } from 'bun:sqlite';
import { afterAll, beforeAll, beforeEach, describe, expect, test } from 'bun:test';
import { rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { LEVEL_SEQUENCE, WORLDS, starsFor, type WorldsResponse } from '../src/shared/game';
import { answersMatch, normalizeAnswer } from '../src/server/game/answers';
import { buildLevelQuestions, TEMPLATES } from '../src/server/game/questions';
import { createRng } from '../src/server/game/random';
import { startServer, type RunningServer } from '../src/server/app';
import { resetAllRateLimits } from '../src/server/security';

const dbPath = join(tmpdir(), `mathquest-stage2-${process.pid}-${Date.now()}.db`);
const publicDir = join(import.meta.dir, '..', 'public');
let running: RunningServer;
let base = '';
let cookie = '';

interface RequestOptions {
  method?: string;
  body?: unknown;
  cookie?: string;
  omitCsrf?: boolean;
}

async function request(path: string, options: RequestOptions = {}): Promise<Response> {
  const headers: Record<string, string> = {};
  if (!options.omitCsrf) headers['X-MQ-Request'] = '1';
  if (options.body !== undefined) headers['Content-Type'] = 'application/json';
  if (options.cookie) headers.Cookie = options.cookie;
  return fetch(`${base}${path}`, {
    method: options.method ?? 'GET',
    headers,
    body: options.body === undefined ? undefined : JSON.stringify(options.body),
  });
}

function sessionCookie(response: Response): string {
  const header = response.headers.get('set-cookie');
  if (!header) throw new Error('Missing Set-Cookie header');
  return header.split(';')[0]!;
}

async function registerUser(username: string): Promise<string> {
  const response = await request('/api/auth/register', {
    method: 'POST',
    body: { username, password: 'quest1234' },
  });
  expect(response.status).toBe(201);
  return sessionCookie(response);
}

interface StoredQuestion {
  key: string;
  prompt: string;
  kind: 'input' | 'choice';
  options: string[] | null;
  answer: string;
  explanation: string;
}

function storedQuestions(attemptId: string): StoredQuestion[] {
  const db = new Database(dbPath, { readonly: true });
  const row = db.query('SELECT questions_json FROM game_attempts WHERE id = ?').get(attemptId) as
    | { questions_json: string }
    | null;
  db.close();
  if (!row) throw new Error('Attempt not found');
  return JSON.parse(row.questions_json) as StoredQuestion[];
}

async function answerAll(attemptId: string, correct: boolean) {
  const questions = storedQuestions(attemptId);
  for (const question of questions) {
    const value = correct ? question.answer : '__إجابة_خاطئة__';
    const response = await request(`/api/game/attempts/${attemptId}/answers`, {
      method: 'POST',
      cookie,
      body: { questionKey: question.key, answer: value },
    });
    expect(response.status).toBe(200);
  }
}

beforeAll(async () => {
  rmSync(dbPath, { force: true });
  running = startServer({ dbPath, publicDir, port: 0, hostname: '127.0.0.1' });
  base = `http://127.0.0.1:${running.server.port}`;
  cookie = await registerUser('بطل_الخريطة');
});

beforeEach(() => {
  resetAllRateLimits();
});

afterAll(() => {
  running?.stop();
  for (const suffix of ['', '-wal', '-shm']) {
    rmSync(`${dbPath}${suffix}`, { force: true });
  }
});

describe('Answer normalization and star rules', () => {
  test('Arabic digits, fractions, decimals and mixed numbers compare correctly', () => {
    expect(normalizeAnswer(' ٣/٤ ')).toBe('3/4');
    expect(answersMatch('3/4', '٣/٤')).toBe(true);
    expect(answersMatch('3/4', '٠٫٧٥')).toBe(true);
    expect(answersMatch('20', '٢٠')).toBe(true);
    expect(answersMatch('2 1/2', '5/2')).toBe(true);
    expect(answersMatch('12', '13')).toBe(false);
    expect(answersMatch('3:4', '3:4')).toBe(true);
  });

  test('star thresholds require 60%, 80% and 100%', () => {
    expect(starsFor(5, 5)).toBe(3);
    expect(starsFor(4, 5)).toBe(2);
    expect(starsFor(3, 5)).toBe(1);
    expect(starsFor(2, 5)).toBe(0);
    expect(starsFor(0, 5)).toBe(0);
  });

  test('every catalog level generates five valid, non-empty questions', () => {
    for (const [index, level] of LEVEL_SEQUENCE.entries()) {
      const questions = buildLevelQuestions(level, 1000 + index);
      expect(questions.length).toBe(level.questionCount);
      expect(new Set(questions.map((question) => question.key)).size).toBe(questions.length);
      for (const question of questions) {
        expect(question.prompt.length).toBeGreaterThan(0);
        expect(question.answer.length).toBeGreaterThan(0);
        expect(question.explanation.length).toBeGreaterThan(0);
        expect(question.points).toBeGreaterThan(0);
        if (question.kind === 'choice') {
          expect(question.options).not.toBeNull();
          expect(question.options).toContain(question.answer);
          expect(new Set(question.options).size).toBe(question.options?.length ?? 0);
        } else {
          expect(question.options).toBeNull();
          expect(answersMatch(question.answer, question.answer)).toBe(true);
        }
      }
    }
  });

  test('the missing-vertex rectangle question always describes a non-degenerate rectangle', () => {
    const template = TEMPLATES.coordinates.find((question) => question.id === 'coord-rectangle-missing-point');
    expect(template).toBeDefined();
    for (const difficulty of ['easy', 'medium', 'hard'] as const) {
      for (let seed = 1; seed <= 100; seed += 1) {
        const question = template!.build(createRng(seed), difficulty);
        const match = /\(2،\s*(\d+)\)\. ما الإحداثي/.exec(question.prompt);
        expect(match).not.toBeNull();
        expect(Number(match?.[1])).not.toBe(1);
      }
    }
  });

  test('each unit ends with a neutral capstone review, without combat framing', () => {
    for (const world of WORLDS) {
      expect(world.levels.at(-1)?.capstone).toBe(true);
      expect(world.levels.slice(0, -1).every((level) => !level.capstone)).toBe(true);
    }
    expect(JSON.stringify(WORLDS)).not.toMatch(/زعيم|معركة|تنين|boss|enemy|combat|fight/i);
  });

  test('catalog follows the verified Grade 7 periods and covers the published sequence', () => {
    expect(WORLDS.map((world) => [world.period, world.planHours])).toEqual([
      ['سبتمبر', 10],
      ['أكتوبر', 20],
      ['نوفمبر', 22],
      ['ديسمبر', 15],
      ['يناير', 21],
      ['فبراير', 20],
      ['مارس', 18],
      ['أبريل–يونيو', 31],
    ]);
    expect(LEVEL_SEQUENCE).toHaveLength(48);
    expect(new Set(LEVEL_SEQUENCE.map((level) => level.id)).size).toBe(48);
    for (const topic of [
      'coordinates', 'negatives', 'angles', 'transformations', 'powers', 'algebra',
      'geometry', 'solids', 'data', 'probability', 'equations', 'pythagorean',
    ]) {
      expect(LEVEL_SEQUENCE.some((level) => level.topic === topic)).toBe(true);
    }
    expect(LEVEL_SEQUENCE.some((level) => level.topic === 'fractions' || level.topic === 'percent' || level.topic === 'stats')).toBe(false);
  });
});

describe('Adventure map and server-authoritative play', () => {
  test('anonymous players cannot read the map or start a level', async () => {
    expect((await request('/api/game/worlds')).status).toBe(401);
    expect(
      (
        await request('/api/game/levels/w1-l1/attempts', {
          method: 'POST',
          body: {},
        })
      ).status,
    ).toBe(401);
  });

  test('a new hero sees eight curriculum periods and only the first level is open', async () => {
    const response = await request('/api/game/worlds', { cookie });
    expect(response.status).toBe(200);
    const data = (await response.json()) as WorldsResponse;
    expect(data.worlds).toHaveLength(8);
    expect(data.totalLevels).toBe(48);
    expect(data.totalStars).toBe(0);
    expect(data.currentLevelId).toBe('w1-l1');
    expect(data.worlds[0]?.levels[0]?.unlocked).toBe(true);
    expect(data.worlds[0]?.levels[1]?.unlocked).toBe(false);
    expect(data.worlds[1]?.unlocked).toBe(false);
  });

  test('locked and unknown levels are rejected', async () => {
    const locked = await request('/api/game/levels/w1-l2/attempts', { method: 'POST', cookie, body: {} });
    expect(locked.status).toBe(403);
    expect(((await locked.json()) as { error: { code: string } }).error.code).toBe('LEVEL_LOCKED');

    const unknown = await request('/api/game/levels/nope/attempts', { method: 'POST', cookie, body: {} });
    expect(unknown.status).toBe(404);
  });

  test('a level can be started, saved on the server, and completed', async () => {
    const start = await request('/api/game/levels/w1-l1/attempts', { method: 'POST', cookie, body: {} });
    expect(start.status).toBe(201);
    const body = (await start.json()) as {
      attempt: {
        id: string;
        status: string;
        level: { id: string; name: string };
        questions: Array<Record<string, unknown>>;
        answered: unknown[];
        score: number;
      };
    };
    expect(body.attempt.level.id).toBe('w1-l1');
    expect(body.attempt.status).toBe('active');
    expect(body.attempt.questions).toHaveLength(5);
    expect(body.attempt.answered).toHaveLength(0);
    for (const question of body.attempt.questions) {
      expect(question.answer).toBeUndefined();
      expect(question.explanation).toBeUndefined();
    }

    const loaded = await request(`/api/game/attempts/${body.attempt.id}`, { cookie });
    expect(loaded.status).toBe(200);
    expect(((await loaded.json()) as { attempt: { id: string } }).attempt.id).toBe(body.attempt.id);

    const questions = storedQuestions(body.attempt.id);
    const first = questions[0]!;
    const answer = await request(`/api/game/attempts/${body.attempt.id}/answers`, {
      method: 'POST',
      cookie,
      body: { questionKey: first.key, answer: first.answer },
    });
    expect(answer.status).toBe(200);
    const answerBody = (await answer.json()) as {
      result: { correct: boolean; correctAnswer: string; explanation: string; pointsEarned: number };
      answeredCount: number;
    };
    expect(answerBody.result.correct).toBe(true);
    expect(answerBody.result.correctAnswer).toBe(first.answer);
    expect(answerBody.result.explanation.length).toBeGreaterThan(0);
    expect(answerBody.result.pointsEarned).toBeGreaterThan(0);
    expect(answerBody.answeredCount).toBe(1);

    const duplicate = await request(`/api/game/attempts/${body.attempt.id}/answers`, {
      method: 'POST',
      cookie,
      body: { questionKey: first.key, answer: first.answer },
    });
    expect(duplicate.status).toBe(409);
    expect(((await duplicate.json()) as { error: { code: string } }).error.code).toBe('ALREADY_ANSWERED');

    for (const question of questions.slice(1)) {
      const response = await request(`/api/game/attempts/${body.attempt.id}/answers`, {
        method: 'POST',
        cookie,
        body: { questionKey: question.key, answer: question.answer },
      });
      expect(response.status).toBe(200);
    }

    const beforeMe = (await (await request('/api/me', { cookie })).json()) as {
      user: { points: number; xp: number };
    };

    const finish = await request(`/api/game/attempts/${body.attempt.id}/finish`, {
      method: 'POST',
      cookie,
      body: {},
    });
    expect(finish.status).toBe(200);
    const result = (await finish.json()) as {
      correct: number;
      total: number;
      stars: number;
      firstClear: boolean;
      unlockedNextLevelId: string | null;
      pointsAwarded: number;
      xpAwarded: number;
      user: { points: number; xp: number };
    };
    expect(result.correct).toBe(5);
    expect(result.total).toBe(5);
    expect(result.stars).toBe(3);
    expect(result.firstClear).toBe(true);
    expect(result.unlockedNextLevelId).toBe('w1-l2');
    expect(result.pointsAwarded).toBeGreaterThanOrEqual(50);
    expect(result.xpAwarded).toBe(result.pointsAwarded);
    expect(result.user.points).toBe(beforeMe.user.points + result.pointsAwarded);
    expect(result.user.xp).toBe(beforeMe.user.xp + result.xpAwarded);

    const again = await request(`/api/game/attempts/${body.attempt.id}/finish`, {
      method: 'POST',
      cookie,
      body: {},
    });
    expect(again.status).toBe(409);

    const map = (await (await request('/api/game/worlds', { cookie })).json()) as WorldsResponse;
    expect(map.totalStars).toBe(3);
    expect(map.clearedLevels).toBe(1);
    expect(map.currentLevelId).toBe('w1-l2');
    expect(map.worlds[0]?.levels[0]?.cleared).toBe(true);
    expect(map.worlds[0]?.levels[0]?.stars).toBe(3);
    expect(map.worlds[0]?.levels[1]?.unlocked).toBe(true);
    expect(map.worlds[0]?.levels[2]?.unlocked).toBe(false);
  }, 30000);

  test('a failed run earns no unlock and can be finished with unanswered questions', async () => {
    const start = await request('/api/game/levels/w1-l2/attempts', { method: 'POST', cookie, body: {} });
    expect(start.status).toBe(201);
    const { attempt } = (await start.json()) as { attempt: { id: string } };
    const questions = storedQuestions(attempt.id);
    const first = questions[0]!;
    const wrong = await request(`/api/game/attempts/${attempt.id}/answers`, {
      method: 'POST',
      cookie,
      body: { questionKey: first.key, answer: '__إجابة_خاطئة__' },
    });
    expect(wrong.status).toBe(200);
    expect(((await wrong.json()) as { result: { correct: boolean } }).result.correct).toBe(false);

    const finish = await request(`/api/game/attempts/${attempt.id}/finish`, {
      method: 'POST',
      cookie,
      body: {},
    });
    expect(finish.status).toBe(200);
    const result = (await finish.json()) as {
      correct: number;
      stars: number;
      firstClear: boolean;
      unlockedNextLevelId: string | null;
      pointsAwarded: number;
    };
    expect(result.correct).toBe(0);
    expect(result.stars).toBe(0);
    expect(result.firstClear).toBe(false);
    expect(result.unlockedNextLevelId).toBeNull();
    expect(result.pointsAwarded).toBe(0);

    const map = (await (await request('/api/game/worlds', { cookie })).json()) as WorldsResponse;
    expect(map.worlds[0]?.levels[1]?.cleared).toBe(false);
    expect(map.worlds[0]?.levels[2]?.unlocked).toBe(false);
  }, 20000);

  test('another account cannot read or answer this hero’s attempt', async () => {
    const otherCookie = await registerUser('غريب_الخريطة');
    const start = await request('/api/game/levels/w1-l1/attempts', { method: 'POST', cookie, body: {} });
    const { attempt } = (await start.json()) as { attempt: { id: string } };

    const read = await request(`/api/game/attempts/${attempt.id}`, { cookie: otherCookie });
    expect(read.status).toBe(404);
    const answer = await request(`/api/game/attempts/${attempt.id}/answers`, {
      method: 'POST',
      cookie: otherCookie,
      body: { questionKey: 'q1', answer: '1' },
    });
    expect(answer.status).toBe(404);
  }, 20000);
});
