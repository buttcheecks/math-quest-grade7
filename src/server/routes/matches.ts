import type { AppContext, AppServer } from '../context';
import { requireAuth } from '../auth';
import { jsonResponse, rateLimit } from '../http';
import { matchHistory } from '../repositories/matches';

export async function handleMatchRoutes(
  req: Request,
  url: URL,
  ctx: AppContext,
  server: AppServer,
): Promise<Response | null> {
  if (req.method === 'GET' && url.pathname === '/api/matches/history') {
    const auth = requireAuth(req, ctx.db);
    rateLimit(req, server, 'match-history', 60, 60 * 1000, auth.user.id);
    return jsonResponse({ matches: matchHistory(ctx.db, auth.user.id) });
  }

  return null;
}
