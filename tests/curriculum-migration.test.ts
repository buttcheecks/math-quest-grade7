import { afterAll, describe, expect, test } from 'bun:test';
import { rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { migrate, openDatabase } from '../src/server/db';
import { createUser } from '../src/server/repositories/users';

const dbPath = join(tmpdir(), `mathquest-curriculum-v6-${process.pid}-${crypto.randomUUID()}.db`);

afterAll(() => {
  for (const suffix of ['', '-wal', '-shm']) rmSync(`${dbPath}${suffix}`, { force: true });
});

describe('curriculum progress reset migration', () => {
  test('resets saved game progress while preserving account and settings', () => {
    const oldDb = openDatabase(dbPath);
    const user = createUser(oldDb, 'CurriculumResetUser', 'not-a-real-password-hash');
    oldDb.query(
      `UPDATE users
       SET points = 120, xp = 140, level = 3, streak = 2, last_practice_date = '2026-12-07',
           total_answered = 10, total_correct = 8, wins = 2, losses = 1
       WHERE id = ?`,
    ).run(user.id);
    oldDb.query("UPDATE player_settings SET language = 'en' WHERE user_id = ?").run(user.id);
    oldDb.query(
      `INSERT INTO level_progress (user_id, level_id, stars, attempts, updated_at)
       VALUES (?, 'w1-l1', 3, 2, '2026-12-07T00:00:00.000Z')`,
    ).run(user.id);
    oldDb.query(
      `INSERT INTO game_attempts (id, user_id, level_id, seed, questions_json, question_count, started_at)
       VALUES ('attempt-old', ?, 'w1-l1', 1, '[]', 5, '2026-12-07T00:00:00.000Z')`,
    ).run(user.id);
    oldDb.query(
      `INSERT INTO matches (id, seed, questions_json, question_count, started_at, created_at)
       VALUES ('match-old', 1, '[]', 5, '2026-12-07T00:00:00.000Z', '2026-12-07T00:00:00.000Z')`,
    ).run();
    oldDb.query(
      `INSERT INTO point_events (id, user_id, amount, reason, created_at)
       VALUES ('event-old', ?, 120, 'level_complete', '2026-12-07T00:00:00.000Z')`,
    ).run(user.id);
    oldDb.exec('DROP TABLE classroom_students;');
    oldDb.exec('DROP TABLE classrooms;');
    oldDb.exec('DROP TABLE admin_audit_log;');
    oldDb.exec('DROP INDEX idx_users_single_owner;');
    oldDb.exec('PRAGMA user_version = 5;');
    oldDb.close();

    const upgraded = openDatabase(dbPath);
    const savedUser = upgraded.query(
      `SELECT username, points, xp, level, streak, last_practice_date, total_answered, total_correct, wins, losses
       FROM users WHERE id = ?`,
    ).get(user.id);
    expect(savedUser).toEqual({
      username: 'CurriculumResetUser',
      points: 0,
      xp: 0,
      level: 1,
      streak: 0,
      last_practice_date: null,
      total_answered: 0,
      total_correct: 0,
      wins: 0,
      losses: 0,
    });
    expect(upgraded.query('SELECT language FROM player_settings WHERE user_id = ?').get(user.id)).toEqual({ language: 'en' });
    expect(upgraded.query('SELECT COUNT(*) AS count FROM level_progress').get()).toEqual({ count: 0 });
    expect(upgraded.query('SELECT COUNT(*) AS count FROM game_attempts').get()).toEqual({ count: 0 });
    expect(upgraded.query('SELECT COUNT(*) AS count FROM matches').get()).toEqual({ count: 0 });
    expect(upgraded.query('SELECT COUNT(*) AS count FROM point_events').get()).toEqual({ count: 0 });
    expect(upgraded.query('PRAGMA user_version').get()).toEqual({ user_version: 9 });
    upgraded.close();
  });

  test('role migration preserves existing account data and foreign-key references', () => {
    const db = openDatabase(':memory:');
    const user = createUser(db, 'RoleMigrationUser', 'not-a-real-password-hash');
    db.query('UPDATE users SET points = 123, xp = 140, total_answered = 9, total_correct = 7 WHERE id = ?').run(user.id);
    db.query(
      `INSERT INTO level_progress (user_id, level_id, stars, attempts, updated_at)
       VALUES (?, 'w1-l1', 2, 3, '2026-12-09T00:00:00.000Z')`,
    ).run(user.id);
    db.exec('DROP TABLE classroom_students;');
    db.exec('DROP TABLE classrooms;');
    db.exec('DROP TABLE admin_audit_log;');
    db.exec('DROP INDEX idx_users_single_owner;');
    db.exec('PRAGMA user_version = 6;');

    migrate(db);

    expect(db.query('SELECT username, points, xp, total_answered, total_correct, role FROM users WHERE id = ?').get(user.id))
      .toEqual({
        username: 'RoleMigrationUser',
        points: 123,
        xp: 140,
        total_answered: 9,
        total_correct: 7,
        role: 'student',
      });
    expect(db.query('SELECT stars FROM level_progress WHERE user_id = ?').get(user.id)).toEqual({ stars: 2 });
    expect(db.query('PRAGMA foreign_key_check').all()).toEqual([]);
    db.exec('DROP TABLE classroom_students;');
    db.exec('DROP TABLE classrooms;');
    db.exec('DROP TABLE admin_audit_log;');
    db.exec('DROP INDEX idx_users_single_owner;');
    db.exec('PRAGMA user_version = 6;');
    migrate(db);
    expect(db.query('PRAGMA user_version').get()).toEqual({ user_version: 9 });
    expect(db.query('SELECT points, xp FROM users WHERE id = ?').get(user.id)).toEqual({ points: 123, xp: 140 });
    expect(db.query('PRAGMA foreign_key_check').all()).toEqual([]);
    db.query("UPDATE users SET role = 'owner' WHERE id = ?").run(user.id);
    expect(() => db.query("UPDATE users SET role = 'invalid' WHERE id = ?").run(user.id)).toThrow();
    const secondUser = createUser(db, 'SecondOwnerCandidate', 'not-a-real-password-hash');
    expect(() => db.query("UPDATE users SET role = 'owner' WHERE id = ?").run(secondUser.id)).toThrow();
    db.close();
  });
});
