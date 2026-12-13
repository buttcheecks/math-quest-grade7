import type { AppContext, AppServer } from '../context';
import { requireRole } from '../auth';
import { HttpError, jsonResponse, nowIso, readJson } from '../http';
import { findUserById } from '../repositories/users';
import { adminRoleChangeSchema } from '../validation';

export async function handleAdminRoutes(
  req: Request,
  url: URL,
  ctx: AppContext,
  _server: AppServer,
): Promise<Response | null> {
  if (req.method === 'GET' && url.pathname === '/api/admin/summary') {
    requireRole(req, ctx.db, ['owner']);
    const counts = ctx.db.query(`
      SELECT
        COUNT(*) AS accounts,
        SUM(CASE WHEN role = 'student' THEN 1 ELSE 0 END) AS students,
        SUM(CASE WHEN role = 'teacher' THEN 1 ELSE 0 END) AS teachers,
        SUM(CASE WHEN role = 'owner' THEN 1 ELSE 0 END) AS owners
      FROM users
    `).get() as { accounts: number; students: number | null; teachers: number | null; owners: number | null };

    return jsonResponse({
      accounts: counts.accounts,
      students: counts.students ?? 0,
      teachers: counts.teachers ?? 0,
      owners: counts.owners ?? 0,
    });
  }

  if (req.method === 'GET' && url.pathname === '/api/admin/accounts') {
    requireRole(req, ctx.db, ['owner']);
    const search = (url.searchParams.get('search') ?? '').trim();
    const role = url.searchParams.get('role') ?? 'all';
    if (search.length > 50) throw new HttpError(400, 'QUERY_TOO_LONG', 'نص البحث طويل جدًا.');
    if (!['all', 'student', 'teacher', 'owner'].includes(role)) {
      throw new HttpError(400, 'INVALID_ROLE_FILTER', 'مرشح الدور غير صالح.');
    }
    const accounts = ctx.db.query(`
      SELECT
        u.id,
        u.username,
        u.role,
        u.created_at AS createdAt,
        u.points,
        u.xp,
        u.total_answered AS totalAnswered,
        u.total_correct AS totalCorrect,
        MAX(s.last_seen_at) AS lastActiveAt
      FROM users u
      LEFT JOIN sessions s ON s.user_id = u.id
      WHERE (? = '' OR instr(lower(u.username), lower(?)) > 0)
        AND (? = 'all' OR u.role = ?)
      GROUP BY u.id
      ORDER BY u.created_at DESC
      LIMIT 250
    `).all(search, search, role, role);
    return jsonResponse({ accounts });
  }

  if (req.method === 'GET' && url.pathname === '/api/admin/audit') {
    requireRole(req, ctx.db, ['owner']);
    const entries = ctx.db.query(`
      SELECT
        a.id,
        a.action,
        a.reason,
        a.affected_username AS affectedUsername,
        actor.username AS administrator,
        a.created_at AS createdAt,
        a.details_json AS details
      FROM admin_audit_log a
      JOIN users actor ON actor.id = a.actor_user_id
      ORDER BY a.created_at DESC
      LIMIT 100
    `).all();
    return jsonResponse({ entries });
  }

  const rolePath = /^\/api\/admin\/accounts\/([^/]+)\/role$/.exec(url.pathname);
  if (req.method === 'PATCH' && rolePath) {
    const admin = requireRole(req, ctx.db, ['owner']);
    const userId = decodeURIComponent(rolePath[1] ?? '');
    if (!userId || userId.includes('/')) throw new HttpError(404, 'NOT_FOUND', 'الحساب غير موجود.');
    const input = await readJson(req, adminRoleChangeSchema);
    const target = findUserById(ctx.db, userId);
    if (!target) throw new HttpError(404, 'USER_NOT_FOUND', 'الحساب غير موجود.');
    if (target.role === 'owner') throw new HttpError(403, 'OWNER_PROTECTED', 'لا يمكن تغيير صلاحيات حساب المالك.');
    if (target.role === input.role) throw new HttpError(409, 'ROLE_UNCHANGED', 'الحساب لديه هذا الدور بالفعل.');

    const now = nowIso();
    ctx.db.transaction(() => {
      const changed = ctx.db.query(`
        UPDATE users SET role = ?, updated_at = ?
        WHERE id = ? AND role = ? AND role <> 'owner'
      `).run(input.role, now, target.id, target.role);
      if (changed.changes !== 1) throw new HttpError(409, 'ACCOUNT_CHANGED', 'تغيّرت بيانات الحساب؛ حدّث القائمة وحاول مجددًا.');
      ctx.db.query(`
        INSERT INTO admin_audit_log
          (id, actor_user_id, affected_user_id, affected_username, action, reason, details_json, created_at)
        VALUES (?, ?, ?, ?, 'role_change', ?, ?, ?)
      `).run(
        crypto.randomUUID(),
        admin.user.id,
        target.id,
        target.username,
        input.reason,
        JSON.stringify({ oldRole: target.role, newRole: input.role }),
        now,
      );
    })();
    return jsonResponse({ id: target.id, username: target.username, role: input.role, updatedAt: now });
  }

  return null;
}
