import { afterEach, describe, expect, test } from 'bun:test';
import { rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { startServer, type RunningServer } from '../src/server/app';
import { openDatabase } from '../src/server/db';
import { createUser } from '../src/server/repositories/users';
import { hashPassword, resetAllRateLimits } from '../src/server/security';

const publicDir = join(import.meta.dir, '..', 'public');
const bootstrapSecret = 'test-only-owner-bootstrap-secret-0123456789abcdef';
const live: Array<{ server: RunningServer; path: string }> = [];

function startFixture() {
  const path = join(tmpdir(), `mathquest-roles-${process.pid}-${crypto.randomUUID()}.db`);
  const server = startServer({
    dbPath: path,
    publicDir,
    port: 0,
    hostname: '127.0.0.1',
    ownerBootstrapSecret: bootstrapSecret,
  });
  live.push({ server, path });
  const base = `http://127.0.0.1:${server.server.port}`;
  return {
    server,
    async request(url: string, options: { method?: string; body?: unknown; cookie?: string; secret?: string } = {}) {
      const headers: Record<string, string> = { 'X-MQ-Request': '1' };
      if (options.body !== undefined) headers['Content-Type'] = 'application/json';
      if (options.cookie) headers.Cookie = options.cookie;
      if (options.secret) headers['X-MQ-Owner-Bootstrap'] = options.secret;
      return fetch(`${base}${url}`, {
        method: options.method ?? 'GET',
        headers,
        body: options.body === undefined ? undefined : JSON.stringify(options.body),
      });
    },
  };
}

function cookie(response: Response): string {
  const value = response.headers.get('set-cookie');
  if (!value) throw new Error('Expected authenticated response cookie');
  return value.split(';')[0]!;
}

afterEach(() => {
  resetAllRateLimits();
  while (live.length) {
    const fixture = live.pop()!;
    fixture.server.stop();
    for (const suffix of ['', '-wal', '-shm']) rmSync(`${fixture.path}${suffix}`, { force: true });
  }
});

describe('role security and protected owner setup', () => {
  test('registration reserves Kosay variations and defaults normal accounts to student', async () => {
    const fixture = startFixture();
    const student = await fixture.request('/api/auth/register', {
      method: 'POST',
      body: { username: 'LearnerOne', password: 'learner1234', role: 'owner' },
    });
    expect(student.status).toBe(201);
    expect(((await student.json()) as { user: { role: string } }).user.role).toBe('student');

    for (const username of ['kosay', 'KOSAY', ' Kosay ']) {
      const response = await fixture.request('/api/auth/register', {
        method: 'POST',
        body: { username, password: 'learner1234' },
      });
      expect(response.status).toBe(400);
    }
  });

  test('operator secret is required to create owner and owner-only endpoint rejects students and teachers', async () => {
    const fixture = startFixture();
    const student = await fixture.request('/api/auth/register', {
      method: 'POST',
      body: { username: 'StudentOne', password: 'student1234' },
    });
    const studentCookie = cookie(student);
    const studentId = ((await student.json()) as { user: { id: string } }).user.id;

    const wrongSecret = await fixture.request('/api/auth/owner-bootstrap', {
      method: 'POST',
      secret: 'wrong',
      body: { password: 'ownerpass1234' },
    });
    expect(wrongSecret.status).toBe(403);
    expect(fixture.server.db.query("SELECT COUNT(*) AS count FROM users WHERE role = 'owner'").get())
      .toEqual({ count: 0 });

    const created = await fixture.request('/api/auth/owner-bootstrap', {
      method: 'POST',
      secret: bootstrapSecret,
      body: { password: 'ownerpass1234' },
    });
    expect(created.status).toBe(201);
    const createdBody = (await created.json()) as { user: { username: string; role: string }; recoveryCodes: string[] };
    expect(createdBody.user).toMatchObject({ username: 'kosay', role: 'owner' });
    expect(createdBody.recoveryCodes).toHaveLength(6);
    const ownerCookie = cookie(created);

    const secondSetup = await fixture.request('/api/auth/owner-bootstrap', {
      method: 'POST',
      secret: bootstrapSecret,
      body: { password: 'anotherpass1234' },
    });
    expect(secondSetup.status).toBe(409);

    const unauthorizedStudent = await fixture.request('/api/admin/summary', { cookie: studentCookie });
    expect(unauthorizedStudent.status).toBe(403);
    const ownerSummary = await fixture.request('/api/admin/summary', { cookie: ownerCookie });
    expect(ownerSummary.status).toBe(200);
    expect(await ownerSummary.json()).toEqual({ accounts: 2, students: 1, teachers: 0, owners: 1 });
    const accountList = await fixture.request('/api/admin/accounts?search=Student&role=student', { cookie: ownerCookie });
    expect(accountList.status).toBe(200);
    const listed = (await accountList.json()) as { accounts: Array<Record<string, unknown>> };
    expect(listed.accounts).toHaveLength(1);
    expect(listed.accounts[0]).toMatchObject({ username: 'StudentOne', role: 'student' });
    expect(listed.accounts[0]).not.toHaveProperty('password_hash');

    const promote = await fixture.request(`/api/admin/accounts/${studentId}/role`, {
      method: 'PATCH',
      cookie: ownerCookie,
      body: { role: 'teacher', reason: 'Approved educator' },
    });
    expect(promote.status).toBe(200);
    expect(fixture.server.db.query('SELECT role FROM users WHERE username = ?').get('StudentOne')).toEqual({ role: 'teacher' });
    const demote = await fixture.request(`/api/admin/accounts/${studentId}/role`, {
      method: 'PATCH',
      cookie: ownerCookie,
      body: { role: 'student', reason: 'Teacher access ended' },
    });
    expect(demote.status).toBe(200);
    expect(fixture.server.db.query("SELECT action, reason FROM admin_audit_log ORDER BY rowid").all()).toEqual([
      { action: 'role_change', reason: 'Approved educator' },
      { action: 'role_change', reason: 'Teacher access ended' },
    ]);
    const ownerId = fixture.server.db.query("SELECT id FROM users WHERE role = 'owner'").get() as { id: string };
    const protectOwner = await fixture.request(`/api/admin/accounts/${ownerId.id}/role`, {
      method: 'PATCH',
      cookie: ownerCookie,
      body: { role: 'student', reason: 'Should be rejected' },
    });
    expect(protectOwner.status).toBe(403);

    const teacher = await fixture.request('/api/auth/register', {
      method: 'POST',
      body: { username: 'TeacherOne', password: 'teacher1234' },
    });
    const teacherBody = (await teacher.json()) as { user: { id: string } };
    fixture.server.db.query("UPDATE users SET role = 'teacher' WHERE id = ?").run(teacherBody.user.id);
    const teacherLogin = await fixture.request('/api/auth/login', {
      method: 'POST',
      body: { username: 'TeacherOne', password: 'teacher1234' },
    });
    const teacherCookie = cookie(teacherLogin);
    const createClass = await fixture.request('/api/teacher/classrooms', {
      method: 'POST',
      cookie: teacherCookie,
      body: { name: 'Grade 7 - A' },
    });
    expect(createClass.status).toBe(201);
    const classroomId = ((await createClass.json()) as { id: string }).id;
    const addStudent = await fixture.request(`/api/teacher/classrooms/${classroomId}/students`, {
      method: 'POST',
      cookie: teacherCookie,
      body: { username: 'StudentOne' },
    });
    expect(addStudent.status).toBe(201);
    const roster = await fixture.request(`/api/teacher/classrooms/${classroomId}/students`, { cookie: teacherCookie });
    expect(roster.status).toBe(200);
    expect(((await roster.json()) as { students: Array<{ username: string }> }).students)
      .toEqual([expect.objectContaining({ username: 'StudentOne', levelsPlayed: 0, starsEarned: 0 })]);
    expect((await fixture.request('/api/teacher/classrooms', { cookie: studentCookie })).status).toBe(403);
    const otherTeacher = await fixture.request('/api/teacher/classrooms/not-owned/students', { cookie: teacherCookie });
    expect(otherTeacher.status).toBe(404);
    const unauthorizedTeacher = await fixture.request('/api/admin/summary', { cookie: cookie(teacherLogin) });
    expect(unauthorizedTeacher.status).toBe(403);
    expect((await fixture.request('/api/admin/accounts', { cookie: cookie(teacherLogin) })).status).toBe(403);
    const anonymous = await fixture.request('/api/admin/summary');
    expect(anonymous.status).toBe(401);
  });

  test('existing Kosay account can be securely claimed without losing progress', async () => {
    const fixture = startFixture();
    const oldPassword = 'oldkosay1234';
    const user = createUser(fixture.server.db, 'KOSAY', await hashPassword(oldPassword));
    fixture.server.db.query(
      'UPDATE users SET points = 321, xp = 345, total_answered = 8, total_correct = 6 WHERE id = ?',
    ).run(user.id);
    fixture.server.db.query(
      `INSERT INTO level_progress (user_id, level_id, stars, attempts, updated_at)
       VALUES (?, 'w1-l1', 2, 4, '2026-12-09T00:00:00.000Z')`,
    ).run(user.id);

    const login = await fixture.request('/api/auth/login', {
      method: 'POST',
      body: { username: 'KOSAY', password: oldPassword },
    });
    expect(login.status).toBe(200);
    expect((await fixture.request('/api/admin/summary', { cookie: cookie(login) })).status).toBe(403);

    const wrongSecret = await fixture.request('/api/auth/owner-bootstrap', {
      method: 'POST',
      secret: 'incorrect-bootstrap-secret',
      body: { password: 'newkosay1234' },
    });
    expect(wrongSecret.status).toBe(403);

    const claim = await fixture.request('/api/auth/owner-bootstrap', {
      method: 'POST',
      secret: bootstrapSecret,
      body: { password: 'newkosay1234' },
    });
    expect(claim.status).toBe(200);
    expect(((await claim.json()) as { user: { username: string; role: string } }).user)
      .toMatchObject({ username: 'kosay', role: 'owner' });
    expect(fixture.server.db.query('SELECT points, xp, total_answered, total_correct FROM users WHERE id = ?').get(user.id))
      .toEqual({ points: 321, xp: 345, total_answered: 8, total_correct: 6 });
    expect(fixture.server.db.query('SELECT stars, attempts FROM level_progress WHERE user_id = ?').get(user.id))
      .toEqual({ stars: 2, attempts: 4 });
    expect(fixture.server.db.query('PRAGMA foreign_key_check').all()).toEqual([]);
  });
});
