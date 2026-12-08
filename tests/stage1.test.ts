import { Database } from 'bun:sqlite';
import { afterAll, beforeAll, beforeEach, describe, expect, test } from 'bun:test';
import { rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { startServer, type RunningServer } from '../src/server/app';
import { resetAllRateLimits } from '../src/server/security';

const dbPath = join(tmpdir(), `mathquest-stage1-${process.pid}-${Date.now()}.db`);
const publicDir = join(import.meta.dir, '..', 'public');
let running: RunningServer;
let base = '';

interface RequestOptions {
  method?: string;
  body?: unknown;
  cookie?: string;
  origin?: string;
  omitCsrf?: boolean;
}

async function request(path: string, options: RequestOptions = {}): Promise<Response> {
  const headers: Record<string, string> = {};
  if (!options.omitCsrf) headers['X-MQ-Request'] = '1';
  if (options.body !== undefined) headers['Content-Type'] = 'application/json';
  if (options.cookie) headers.Cookie = options.cookie;
  if (options.origin) headers.Origin = options.origin;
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

async function registerUser(username: string, password = 'quest1234') {
  const response = await request('/api/auth/register', {
    method: 'POST',
    body: { username, password },
  });
  expect(response.status).toBe(201);
  const body = (await response.json()) as {
    user: { id: string; username: string; avatar: string };
    recoveryCodes: string[];
  };
  return { response, body, cookie: sessionCookie(response), username, password };
}

beforeAll(() => {
  rmSync(dbPath, { force: true });
  running = startServer({ dbPath, publicDir, port: 0, hostname: '127.0.0.1' });
  base = `http://127.0.0.1:${running.server.port}`;
});

beforeEach(() => {
  // Tests share one loopback IP; clear buckets so unrelated tests do not collide.
  resetAllRateLimits();
});

afterAll(() => {
  running?.stop();
  for (const suffix of ['', '-wal', '-shm']) {
    rmSync(`${dbPath}${suffix}`, { force: true });
  }
});

describe('Foundation and storage', () => {
  test('health endpoint and SPA are served', async () => {
    const health = await request('/api/health');
    expect(health.status).toBe(200);
    expect(await health.json()).toMatchObject({ ok: true });

    const page = await request('/');
    expect(page.status).toBe(200);
    expect(page.headers.get('content-type')).toContain('text/html');

    const route = await request('/profile');
    expect(route.status).toBe(200);
    expect(route.headers.get('content-type')).toContain('text/html');
  });

  test('mutations require the CSRF header and same origin', async () => {
    const missing = await request('/api/auth/login', {
      method: 'POST',
      body: { username: 'Nobody', password: 'quest1234' },
      omitCsrf: true,
    });
    expect(missing.status).toBe(403);

    const crossOrigin = await request('/api/auth/login', {
      method: 'POST',
      body: { username: 'Nobody', password: 'quest1234' },
      origin: 'https://evil.example',
    });
    expect(crossOrigin.status).toBe(403);
  });

  test('a client build and security headers are present', async () => {
    const script = await request('/main.js');
    expect(script.status).toBe(200);
    expect(script.headers.get('content-type')).toContain('javascript');
    expect(await script.text()).toContain('ماث كويست');
    const csp = (await request('/')).headers.get('content-security-policy');
    expect(csp).toContain("default-src 'self'");
    expect(script.headers.get('x-content-type-options')).toBe('nosniff');
  });

  test('the app is installable: manifest, service worker and icons are served', async () => {
    const manifestResponse = await request('/manifest.webmanifest');
    expect(manifestResponse.status).toBe(200);
    expect(manifestResponse.headers.get('content-type')).toContain('manifest');
    const manifest = (await manifestResponse.json()) as {
      name: string;
      display: string;
      icons: Array<{ src: string; sizes: string; type: string }>;
    };
    expect(manifest.name).toBe('ماث كويست');
    expect(manifest.display).toBe('standalone');
    expect(manifest.icons.length).toBeGreaterThanOrEqual(3);

    const worker = await request('/sw.js');
    expect(worker.status).toBe(200);
    expect(worker.headers.get('content-type')).toContain('javascript');
    expect(await worker.text()).toContain("addEventListener('fetch'");

    for (const icon of manifest.icons) {
      const iconResponse = await request(icon.src);
      expect(iconResponse.status).toBe(200);
      expect(iconResponse.headers.get('content-type')).toContain('image/png');
    }

    const html = await (await request('/')).text();
    expect(html).toContain('rel="manifest"');
    expect(html).toContain('/icons/icon-180.png');
  });
});

describe('Registration and authentication', () => {
  test('register creates a secure account and one-time recovery codes', async () => {
    const { response, body, cookie } = await registerUser('SkyMage');
    expect(body.user.username).toBe('SkyMage');
    expect(body.recoveryCodes).toHaveLength(6);
    expect(new Set(body.recoveryCodes).size).toBe(6);
    expect(cookie.startsWith('mq_session=')).toBe(true);

    const setCookie = response.headers.get('set-cookie') ?? '';
    expect(setCookie).toContain('HttpOnly');
    expect(setCookie).toContain('SameSite=Lax');
    expect(setCookie).toContain('Path=/');
    expect(setCookie).not.toContain('Secure'); // HTTP test server

    const db = new Database(dbPath, { readonly: true });
    const user = db.query('SELECT username, password_hash FROM users WHERE username = ?').get('SkyMage') as {
      username: string;
      password_hash: string;
    };
    expect(user.password_hash.startsWith('$argon2id$')).toBe(true);
    expect(user.password_hash).not.toContain('quest1234');
    const storedCodes = db.query('SELECT code_hash FROM recovery_codes WHERE user_id = ?').all(body.user.id) as Array<{
      code_hash: string;
    }>;
    expect(storedCodes).toHaveLength(6);
    for (const code of storedCodes) {
      expect(body.recoveryCodes).not.toContain(code.code_hash);
      expect(code.code_hash).toMatch(/^[a-f0-9]{64}$/);
    }
    db.close();
  });

  test('usernames are unique case-insensitively', async () => {
    const duplicate = await request('/api/auth/register', {
      method: 'POST',
      body: { username: 'skymage', password: 'another123' },
    });
    expect(duplicate.status).toBe(409);
    expect(((await duplicate.json()) as { error: { code: string } }).error.code).toBe('USERNAME_TAKEN');
  });

  test('Arabic usernames and passwords work end to end', async () => {
    const { body } = await registerUser('نجم_السماء', 'نجوم1234');
    expect(body.user.username).toBe('نجم_السماء');

    const login = await request('/api/auth/login', {
      method: 'POST',
      body: { username: 'نجم_السماء', password: 'نجوم1234' },
    });
    expect(login.status).toBe(200);

    const wrong = await request('/api/auth/login', {
      method: 'POST',
      body: { username: 'نجم_السماء', password: 'نجوم12345' },
    });
    expect(wrong.status).toBe(401);
  });

  test('registration rejects weak credentials and reserved names', async () => {
    const weak = await request('/api/auth/register', {
      method: 'POST',
      body: { username: 'WeakMage', password: 'short' },
    });
    expect(weak.status).toBe(400);
    expect(((await weak.json()) as { error: { fields: Record<string, string> } }).error.fields.password).toBeTruthy();

    const reserved = await request('/api/auth/register', {
      method: 'POST',
      body: { username: 'admin', password: 'quest1234' },
    });
    expect(reserved.status).toBe(400);
  });

  test('login works case-insensitively and rejects wrong passwords', async () => {
    const login = await request('/api/auth/login', {
      method: 'POST',
      body: { username: 'skymage', password: 'quest1234' },
    });
    expect(login.status).toBe(200);
    const cookie = sessionCookie(login);

    const me = await request('/api/me', { cookie });
    expect(me.status).toBe(200);
    expect(((await me.json()) as { user: { username: string } }).user.username).toBe('SkyMage');

    const wrong = await request('/api/auth/login', {
      method: 'POST',
      body: { username: 'SkyMage', password: 'wrong-password' },
    });
    expect(wrong.status).toBe(401);

    const anonymous = await request('/api/me');
    expect(anonymous.status).toBe(401);
  });

  test('username availability is accurate', async () => {
    const taken = await request('/api/auth/username-available?username=SKYMAGE');
    expect(((await taken.json()) as { available: boolean }).available).toBe(false);
    const free = await request('/api/auth/username-available?username=NewHero');
    expect(((await free.json()) as { available: boolean }).available).toBe(true);
  });
});

describe('Profiles, settings and sessions', () => {
  test('profile customization persists', async () => {
    const { cookie } = await registerUser('RuneFox');
    const update = await request('/api/profile', {
      method: 'PATCH',
      cookie,
      body: { avatar: 'tide', title: 'numerist' },
    });
    expect(update.status).toBe(200);
    const updated = (await update.json()) as { user: { avatar: string; title: string } };
    expect(updated.user.avatar).toBe('tide');
    expect(updated.user.title).toBe('numerist');

    const me = await request('/api/me', { cookie });
    const meBody = (await me.json()) as { user: { avatar: string; title: string; level: number; xpForNext: number } };
    expect(meBody.user.avatar).toBe('tide');
    expect(meBody.user.title).toBe('numerist');
    expect(meBody.user.level).toBe(1);
    expect(meBody.user.xpForNext).toBe(100);

    const invalid = await request('/api/profile', {
      method: 'PATCH',
      cookie,
      body: { avatar: 'not-an-avatar' },
    });
    expect(invalid.status).toBe(400);
  });

  test('settings changes persist and reject empty updates', async () => {
    const { cookie } = await registerUser('NightOwl');
    const update = await request('/api/settings', {
      method: 'PATCH',
      cookie,
      body: { language: 'en', soundEnabled: false, reducedMotion: true, showOnline: false },
    });
    expect(update.status).toBe(200);
    const body = (await update.json()) as { settings: Record<string, boolean | string> };
    expect(body.settings).toMatchObject({ language: 'en', soundEnabled: false, reducedMotion: true, showOnline: false });

    const me = await request('/api/me', { cookie });
    const meBody = (await me.json()) as { settings: Record<string, boolean | string> };
    expect(meBody.settings.showOnline).toBe(false);
    expect(meBody.settings.language).toBe('en');

    const empty = await request('/api/settings', { method: 'PATCH', cookie, body: {} });
    expect(empty.status).toBe(400);
  });

  test('sessions can be listed and revoked', async () => {
    const first = await registerUser('TwinSessions');
    const second = await request('/api/auth/login', {
      method: 'POST',
      body: { username: first.username, password: first.password },
    });
    const secondCookie = sessionCookie(second);

    const list = await request('/api/account/sessions', { cookie: first.cookie });
    const listBody = (await list.json()) as { sessions: Array<{ id: string; current: boolean }> };
    expect(listBody.sessions).toHaveLength(2);
    expect(listBody.sessions.filter((session) => session.current)).toHaveLength(1);

    const target = listBody.sessions.find((session) => session.id !== listBody.sessions.find((s) => s.current)?.id);
    expect(target).toBeTruthy();
    const revoke = await request(`/api/account/sessions/${target!.id}`, {
      method: 'DELETE',
      cookie: first.cookie,
    });
    expect(revoke.status).toBe(204);

    const after = await request('/api/account/sessions', { cookie: first.cookie });
    expect(((await after.json()) as { sessions: unknown[] }).sessions).toHaveLength(1);

    const revokedSession = await request('/api/me', { cookie: secondCookie });
    expect(revokedSession.status).toBe(401);
  });

  test('revoking the current session signs that device out', async () => {
    const account = await registerUser('SelfRevoke');
    const list = await request('/api/account/sessions', { cookie: account.cookie });
    const listBody = (await list.json()) as { sessions: Array<{ id: string; current: boolean }> };
    const current = listBody.sessions.find((session) => session.current);
    expect(current).toBeTruthy();

    const revoke = await request(`/api/account/sessions/${current!.id}`, {
      method: 'DELETE',
      cookie: account.cookie,
    });
    expect(revoke.status).toBe(204);
    expect(revoke.headers.get('set-cookie')).toContain('mq_session=');
    expect((await request('/api/me', { cookie: account.cookie })).status).toBe(401);
  });

  test('a user cannot revoke another user\'s session', async () => {
    const owner = await registerUser('SessionOwner');
    const attacker = await registerUser('SessionAttacker');
    const ownerList = await request('/api/account/sessions', { cookie: owner.cookie });
    const ownerSession = ((await ownerList.json()) as { sessions: Array<{ id: string }> }).sessions[0]!;

    const attempt = await request(`/api/account/sessions/${ownerSession.id}`, {
      method: 'DELETE',
      cookie: attacker.cookie,
    });
    expect(attempt.status).toBe(204);

    const stillValid = await request('/api/me', { cookie: owner.cookie });
    expect(stillValid.status).toBe(200);
  });
});

describe('Password and recovery flows', () => {
  test('password change rotates the session and revokes other devices', async () => {
    const account = await registerUser('StarSmith');
    const other = await request('/api/auth/login', {
      method: 'POST',
      body: { username: account.username, password: account.password },
    });
    const otherCookie = sessionCookie(other);

    const change = await request('/api/account/password', {
      method: 'POST',
      cookie: account.cookie,
      body: { currentPassword: 'quest1234', newPassword: 'newpass123' },
    });
    expect(change.status).toBe(200);
    const newCookie = sessionCookie(change);

    expect((await request('/api/me', { cookie: account.cookie })).status).toBe(401);
    expect((await request('/api/me', { cookie: otherCookie })).status).toBe(401);
    expect((await request('/api/me', { cookie: newCookie })).status).toBe(200);

    const oldLogin = await request('/api/auth/login', {
      method: 'POST',
      body: { username: account.username, password: 'quest1234' },
    });
    expect(oldLogin.status).toBe(401);
    const newLogin = await request('/api/auth/login', {
      method: 'POST',
      body: { username: account.username, password: 'newpass123' },
    });
    expect(newLogin.status).toBe(200);
  });

  test('recovery codes reset the password, are single-use, and revoke sessions', async () => {
    const account = await registerUser('RecoveryRaven');
    const code = account.body.recoveryCodes[0]!;

    const recover = await request('/api/auth/recover', {
      method: 'POST',
      body: { username: account.username, recoveryCode: code, newPassword: 'phoenix123' },
    });
    expect(recover.status).toBe(200);
    expect((await request('/api/me', { cookie: account.cookie })).status).toBe(401);

    const reuse = await request('/api/auth/recover', {
      method: 'POST',
      body: { username: account.username, recoveryCode: code, newPassword: 'another123' },
    });
    expect(reuse.status).toBe(401);

    const newLogin = await request('/api/auth/login', {
      method: 'POST',
      body: { username: account.username, password: 'phoenix123' },
    });
    expect(newLogin.status).toBe(200);
    const me = await request('/api/me', { cookie: sessionCookie(newLogin) });
    const meBody = (await me.json()) as { recoveryCodesRemaining: number };
    expect(meBody.recoveryCodesRemaining).toBe(5);
  });

  test('recovery codes can be regenerated with the password', async () => {
    const account = await registerUser('CodeKeeper');
    const wrong = await request('/api/account/recovery-codes', {
      method: 'POST',
      cookie: account.cookie,
      body: { password: 'wrong-password' },
    });
    expect(wrong.status).toBe(400);

    const regenerated = await request('/api/account/recovery-codes', {
      method: 'POST',
      cookie: account.cookie,
      body: { password: account.password },
    });
    expect(regenerated.status).toBe(200);
    const body = (await regenerated.json()) as { recoveryCodes: string[] };
    expect(body.recoveryCodes).toHaveLength(6);
    expect(body.recoveryCodes).not.toContain(account.body.recoveryCodes[0]);

    const me = await request('/api/me', { cookie: account.cookie });
    expect(((await me.json()) as { recoveryCodesRemaining: number }).recoveryCodesRemaining).toBe(6);
  });

  test('logout-all revokes every device', async () => {
    const account = await registerUser('AllOut');
    const second = await request('/api/auth/login', {
      method: 'POST',
      body: { username: account.username, password: account.password },
    });
    const secondCookie = sessionCookie(second);

    const logoutAll = await request('/api/account/logout-all', { method: 'POST', cookie: account.cookie });
    expect(logoutAll.status).toBe(200);
    expect((await request('/api/me', { cookie: account.cookie })).status).toBe(401);
    expect((await request('/api/me', { cookie: secondCookie })).status).toBe(401);
  });
});

describe('Abuse protection and persistence', () => {
  test('login attempts per username are rate limited', async () => {
    let lastStatus = 0;
    for (let attempt = 0; attempt < 11; attempt += 1) {
      const response = await request('/api/auth/login', {
        method: 'POST',
        body: { username: 'RateLimitedHero', password: 'wrongpass1' },
      });
      lastStatus = response.status;
    }
    expect(lastStatus).toBe(429);
  }, 20000);

  test('accounts, sessions and settings survive a server restart', async () => {
    const account = await registerUser('PersistHero');
    const settingsUpdate = await request('/api/settings', {
      method: 'PATCH',
      cookie: account.cookie,
      body: { language: 'en' },
    });
    expect(settingsUpdate.status).toBe(200);
    await request('/api/profile', {
      method: 'PATCH',
      cookie: account.cookie,
      body: { avatar: 'frost', title: 'runeseeker' },
    });

    running.stop();
    running = startServer({ dbPath, publicDir, port: 0, hostname: '127.0.0.1' });
    base = `http://127.0.0.1:${running.server.port}`;

    const me = await request('/api/me', { cookie: account.cookie });
    expect(me.status).toBe(200);
    const meBody = (await me.json()) as {
      user: { username: string; avatar: string; title: string };
      settings: { language: string };
    };
    expect(meBody.user.username).toBe('PersistHero');
    expect(meBody.user.avatar).toBe('frost');
    expect(meBody.user.title).toBe('runeseeker');
    expect(meBody.settings.language).toBe('en');

    const login = await request('/api/auth/login', {
      method: 'POST',
      body: { username: 'PersistHero', password: account.password },
    });
    expect(login.status).toBe(200);
  }, 20000);
});
