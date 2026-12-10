import type { Database } from 'bun:sqlite';
import { timingSafeEqual } from 'node:crypto';
import type { MeResponse } from '../../shared/types';
import { getAuth, requireAuth, rotateSession, startSession, endSession } from '../auth';
import type { AppServer } from '../context';
import { HttpError, jsonResponse, rateLimit, readJson } from '../http';
import {
  clearSessionCookie,
  hashPassword,
  randomToken,
  sessionCookie,
  sha256,
  verifyPassword,
} from '../security';
import {
  consumeRecoveryCode,
  countUnusedRecoveryCodes,
  replaceRecoveryCodes,
} from '../repositories/recovery';
import {
  countActiveSessions,
  deleteAllSessions,
  deleteOtherSessions,
  deleteSession,
  listSessions,
} from '../repositories/sessions';
import {
  createUser,
  findUserById,
  findUserByUsername,
  getSettings,
  recordAuthEvent,
  serializeSettings,
  serializeUser,
  usernameExists,
  updatePasswordHash,
  type UserRow,
} from '../repositories/users';
import {
  changePasswordSchema,
  loginSchema,
  ownerBootstrapSchema,
  recoverSchema,
  registerSchema,
  regenerateRecoverySchema,
} from '../validation';
import type { AppContext } from '../context';

let dummyPasswordHash: Promise<string> | null = null;
function getDummyHash(): Promise<string> {
  if (!dummyPasswordHash) dummyPasswordHash = hashPassword(randomToken(18));
  return dummyPasswordHash;
}

export function buildMe(db: Database, user: UserRow): MeResponse {
  return {
    user: serializeUser(user),
    settings: serializeSettings(getSettings(db, user.id)),
    recoveryCodesRemaining: countUnusedRecoveryCodes(db, user.id),
    activeSessions: countActiveSessions(db, user.id),
  };
}

function cookieFor(req: Request, token: string, ctx: AppContext): string {
  return sessionCookie(req, token, ctx.sessionTtlDays * 24 * 60 * 60);
}

function isUniqueUsernameError(error: unknown): boolean {
  return String(error).toLowerCase().includes('unique') && String(error).toLowerCase().includes('username');
}

function bootstrapSecretMatches(expected: string, provided: string): boolean {
  return timingSafeEqual(Buffer.from(sha256(expected)), Buffer.from(sha256(provided)));
}

async function bootstrapOwner(req: Request, ctx: AppContext, server: AppServer): Promise<Response> {
  rateLimit(req, server, 'owner-bootstrap', 5, 60 * 60 * 1000);
  const expectedSecret = ctx.ownerBootstrapSecret;
  if (!expectedSecret || expectedSecret.length < 32) {
    throw new HttpError(404, 'NOT_FOUND', 'المسار غير موجود.');
  }
  const providedSecret = req.headers.get('x-mq-owner-bootstrap') ?? '';
  if (!bootstrapSecretMatches(expectedSecret, providedSecret)) {
    throw new HttpError(403, 'FORBIDDEN', 'بيانات التهيئة غير صحيحة.');
  }

  const input = await readJson(req, ownerBootstrapSchema);
  if (ctx.db.query("SELECT 1 FROM users WHERE role = 'owner' LIMIT 1").get()) {
    throw new HttpError(409, 'OWNER_ALREADY_CONFIGURED', 'تم إعداد حساب المالك بالفعل.');
  }

  let user = findUserByUsername(ctx.db, 'kosay');
  if (user) {
    if (!input.currentPassword || !(await verifyPassword(input.currentPassword, user.password_hash))) {
      throw new HttpError(403, 'EXISTING_ACCOUNT_PROOF_REQUIRED', 'أدخل كلمة المرور الحالية لحساب kosay لإثبات ملكيته.');
    }
  } else if (input.currentPassword) {
    throw new HttpError(400, 'UNEXPECTED_CURRENT_PASSWORD', 'لا حاجة لكلمة المرور الحالية عند إنشاء الحساب لأول مرة.');
  }

  const passwordHash = await hashPassword(input.password);
  let created = false;
  if (!user) {
    try {
      user = createUser(ctx.db, 'kosay', passwordHash);
      created = true;
    } catch (error) {
      if (isUniqueUsernameError(error)) {
        throw new HttpError(409, 'OWNER_SETUP_RACE', 'تغيّرت بيانات الحساب أثناء التهيئة؛ أعد المحاولة.');
      }
      throw error;
    }
  }

  const target = user;
  const expectedOldHash = target.password_hash;
  ctx.db.transaction(() => {
    if (ctx.db.query("SELECT 1 FROM users WHERE role = 'owner' LIMIT 1").get()) {
      throw new HttpError(409, 'OWNER_ALREADY_CONFIGURED', 'تم إعداد حساب المالك بالفعل.');
    }
    const latest = findUserById(ctx.db, target.id);
    if (!latest || latest.password_hash !== expectedOldHash) {
      throw new HttpError(409, 'OWNER_SETUP_RACE', 'تغيّرت بيانات الحساب أثناء التهيئة؛ أعد المحاولة.');
    }
    ctx.db.query("UPDATE users SET username = 'kosay', role = 'owner', password_hash = ?, updated_at = ? WHERE id = ?")
      .run(passwordHash, new Date().toISOString(), target.id);
    deleteAllSessions(ctx.db, target.id);
  })();

  const recoveryCodes = replaceRecoveryCodes(ctx.db, target.id);
  recordAuthEvent(ctx.db, 'owner_bootstrap', target.id, 'kosay');
  const { token } = startSession(req, ctx.db, target.id, ctx.sessionTtlDays);
  const refreshed = findUserById(ctx.db, target.id);
  if (!refreshed) throw new Error('Owner account disappeared during bootstrap');
  return jsonResponse(
    { ...buildMe(ctx.db, refreshed), recoveryCodes },
    { status: created ? 201 : 200, headers: { 'Set-Cookie': cookieFor(req, token, ctx) } },
  );
}

async function register(req: Request, ctx: AppContext, server: AppServer): Promise<Response> {
  rateLimit(req, server, 'register', 12, 60 * 60 * 1000);
  const input = await readJson(req, registerSchema);
  if (usernameExists(ctx.db, input.username)) {
    throw new HttpError(409, 'USERNAME_TAKEN', 'اسم المستخدم هذا مأخوذ بالفعل.', {
      username: 'اسم المستخدم هذا مأخوذ بالفعل.',
    });
  }

  const passwordHash = await hashPassword(input.password);
  let user: UserRow;
  try {
    user = createUser(ctx.db, input.username, passwordHash);
  } catch (error) {
    if (isUniqueUsernameError(error)) {
      throw new HttpError(409, 'USERNAME_TAKEN', 'اسم المستخدم هذا مأخوذ بالفعل.', {
        username: 'اسم المستخدم هذا مأخوذ بالفعل.',
      });
    }
    throw error;
  }

  const recoveryCodes = replaceRecoveryCodes(ctx.db, user.id);
  recordAuthEvent(ctx.db, 'register', user.id, user.username);
  const { token } = startSession(req, ctx.db, user.id, ctx.sessionTtlDays);
  const me = buildMe(ctx.db, user);
  return jsonResponse(
    { ...me, recoveryCodes },
    { status: 201, headers: { 'Set-Cookie': cookieFor(req, token, ctx) } },
  );
}

async function login(req: Request, ctx: AppContext, server: AppServer): Promise<Response> {
  rateLimit(req, server, 'login-ip', 60, 10 * 60 * 1000);
  const input = await readJson(req, loginSchema);
  rateLimit(req, server, 'login-user', 10, 10 * 60 * 1000, input.username);

  const user = findUserByUsername(ctx.db, input.username);
  const hash = user?.password_hash ?? (await getDummyHash());
  const valid = await verifyPassword(input.password, hash);

  if (!user || !valid) {
    recordAuthEvent(ctx.db, 'login_failed', user?.id ?? null, input.username);
    throw new HttpError(401, 'INVALID_CREDENTIALS', 'اسم المستخدم أو كلمة المرور غير صحيحة.');
  }
  if (user.is_disabled === 1) {
    recordAuthEvent(ctx.db, 'login_disabled', user.id, user.username);
    throw new HttpError(403, 'ACCOUNT_DISABLED', 'تم تعطيل هذا الحساب.');
  }

  recordAuthEvent(ctx.db, 'login', user.id, user.username);
  const { token } = startSession(req, ctx.db, user.id, ctx.sessionTtlDays);
  return jsonResponse(buildMe(ctx.db, user), {
    headers: { 'Set-Cookie': cookieFor(req, token, ctx) },
  });
}

async function recover(req: Request, ctx: AppContext, server: AppServer): Promise<Response> {
  rateLimit(req, server, 'recover-ip', 15, 60 * 60 * 1000);
  const input = await readJson(req, recoverSchema);
  rateLimit(req, server, 'recover-user', 8, 60 * 60 * 1000, input.username);

  const user = findUserByUsername(ctx.db, input.username);
  if (!user) {
    recordAuthEvent(ctx.db, 'recover_failed', null, input.username);
    throw new HttpError(401, 'INVALID_RECOVERY', 'اسم المستخدم أو كود الاسترداد غير صحيح.');
  }

  const newHash = await hashPassword(input.newPassword);
  const consumed = consumeRecoveryCode(ctx.db, user.id, input.recoveryCode);
  if (!consumed) {
    recordAuthEvent(ctx.db, 'recover_failed', user.id, user.username);
    throw new HttpError(401, 'INVALID_RECOVERY', 'اسم المستخدم أو كود الاسترداد غير صحيح.');
  }

  updatePasswordHash(ctx.db, user.id, newHash);
  deleteAllSessions(ctx.db, user.id);
  recordAuthEvent(ctx.db, 'recover_success', user.id, user.username);
  return jsonResponse({ message: 'تم تحديث كلمة المرور. سجّل الدخول بكلمة المرور الجديدة.' });
}

async function changePassword(req: Request, ctx: AppContext, server: AppServer): Promise<Response> {
  const auth = requireAuth(req, ctx.db);
  rateLimit(req, server, 'password-change', 10, 60 * 60 * 1000, auth.user.id);
  const input = await readJson(req, changePasswordSchema);

  if (input.currentPassword === input.newPassword) {
    throw new HttpError(400, 'SAME_PASSWORD', 'اختر كلمة مرور مختلفة.', {
      newPassword: 'اختر كلمة مرور مختلفة.',
    });
  }
  const valid = await verifyPassword(input.currentPassword, auth.user.password_hash);
  if (!valid) {
    throw new HttpError(400, 'WRONG_PASSWORD', 'كلمة المرور الحالية غير صحيحة.', {
      currentPassword: 'كلمة المرور الحالية غير صحيحة.',
    });
  }

  const newHash = await hashPassword(input.newPassword);
  updatePasswordHash(ctx.db, auth.user.id, newHash);
  deleteOtherSessions(ctx.db, auth.user.id, auth.session.id);
  const rotated = rotateSession(req, ctx.db, auth.user.id, auth.session.id, ctx.sessionTtlDays);
  recordAuthEvent(ctx.db, 'password_change', auth.user.id, auth.user.username);

  const refreshed = findUserById(ctx.db, auth.user.id);
  if (!refreshed) throw new HttpError(404, 'NOT_FOUND', 'الحساب غير موجود.');
  return jsonResponse(
    { ...buildMe(ctx.db, refreshed), message: 'تم تحديث كلمة المرور. تم تسجيل الخروج من الأجهزة الأخرى.' },
    { headers: { 'Set-Cookie': cookieFor(req, rotated.token, ctx) } },
  );
}

async function regenerateRecovery(req: Request, ctx: AppContext, server: AppServer): Promise<Response> {
  const auth = requireAuth(req, ctx.db);
  rateLimit(req, server, 'recovery-regenerate', 6, 60 * 60 * 1000, auth.user.id);
  const input = await readJson(req, regenerateRecoverySchema);
  const valid = await verifyPassword(input.password, auth.user.password_hash);
  if (!valid) {
    throw new HttpError(400, 'WRONG_PASSWORD', 'كلمة المرور غير صحيحة.', {
      password: 'كلمة المرور غير صحيحة.',
    });
  }
  const recoveryCodes = replaceRecoveryCodes(ctx.db, auth.user.id);
  recordAuthEvent(ctx.db, 'recovery_regenerated', auth.user.id, auth.user.username);
  return jsonResponse({ recoveryCodes });
}

export async function handleAuthRoutes(
  req: Request,
  url: URL,
  ctx: AppContext,
  server: AppServer,
): Promise<Response | null> {
  const path = url.pathname;

  if (req.method === 'GET' && path === '/api/auth/username-available') {
    rateLimit(req, server, 'username-check', 120, 60 * 1000);
    const value = (url.searchParams.get('username') ?? '').trim();
    const parsed = registerSchema.shape.username.safeParse(value);
    if (!parsed.success) {
      return jsonResponse({ available: false, message: parsed.error.issues[0]?.message ?? 'اسم المستخدم غير صالح.' });
    }
    return jsonResponse({
      available: !usernameExists(ctx.db, parsed.data),
      message: usernameExists(ctx.db, parsed.data) ? 'اسم المستخدم هذا مأخوذ بالفعل.' : 'اسم المستخدم متاح.',
    });
  }

  if (req.method === 'POST' && path === '/api/auth/register') return register(req, ctx, server);
  if (req.method === 'POST' && path === '/api/auth/owner-bootstrap') return bootstrapOwner(req, ctx, server);
  if (req.method === 'POST' && path === '/api/auth/login') return login(req, ctx, server);
  if (req.method === 'POST' && path === '/api/auth/recover') return recover(req, ctx, server);

  if (req.method === 'POST' && path === '/api/auth/logout') {
    const auth = getAuth(req, ctx.db);
    if (auth) endSession(ctx.db, auth.user.id, auth.session.id);
    return new Response(null, {
      status: 204,
      headers: { 'Set-Cookie': clearSessionCookie(req) },
    });
  }

  if (req.method === 'GET' && path === '/api/me') {
    const auth = requireAuth(req, ctx.db);
    return jsonResponse(buildMe(ctx.db, auth.user));
  }

  if (req.method === 'GET' && path === '/api/account/sessions') {
    const auth = requireAuth(req, ctx.db);
    return jsonResponse({ sessions: listSessions(ctx.db, auth.user.id, auth.session.id) });
  }

  if (req.method === 'DELETE' && path.startsWith('/api/account/sessions/')) {
    const auth = requireAuth(req, ctx.db);
    const sessionId = decodeURIComponent(path.slice('/api/account/sessions/'.length));
    if (!sessionId || sessionId.includes('/')) {
      throw new HttpError(404, 'NOT_FOUND', 'الجلسة غير موجودة.');
    }
    const wasCurrent = sessionId === auth.session.id;
    deleteSession(ctx.db, sessionId, auth.user.id);
    const headers: Record<string, string> = {};
    if (wasCurrent) headers['Set-Cookie'] = clearSessionCookie(req);
    return new Response(null, { status: 204, headers });
  }

  if (req.method === 'POST' && path === '/api/account/logout-all') {
    const auth = requireAuth(req, ctx.db);
    deleteAllSessions(ctx.db, auth.user.id);
    recordAuthEvent(ctx.db, 'logout_all', auth.user.id, auth.user.username);
    return jsonResponse(
      { message: 'تم تسجيل الخروج من كل الأجهزة.' },
      { headers: { 'Set-Cookie': clearSessionCookie(req) } },
    );
  }

  if (req.method === 'POST' && path === '/api/account/password') {
    return changePassword(req, ctx, server);
  }

  if (req.method === 'POST' && path === '/api/account/recovery-codes') {
    return regenerateRecovery(req, ctx, server);
  }

  return null;
}
