import type { AppContext, AppServer } from '../context';
import { requireRole } from '../auth';
import { jsonResponse } from '../http';

export function handleAdminRoutes(
  req: Request,
  url: URL,
  ctx: AppContext,
  _server: AppServer,
): Response | null {
  if (req.method !== 'GET' || url.pathname !== '/api/admin/summary') return null;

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
