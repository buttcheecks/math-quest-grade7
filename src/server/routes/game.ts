import { requireAuth } from '../auth';
import type { AppContext, AppServer } from '../context';
import { HttpError, jsonResponse, rateLimit, readJson } from '../http';
import {
  buildWorldsResponse,
  finishAttempt,
  getAttempt,
  startAttempt,
  submitAnswer,
} from '../repositories/game';
import { submitAnswerSchema } from '../validation';

function decodeSegment(value: string): string {
  try {
    return decodeURIComponent(value);
  } catch {
    throw new HttpError(404, 'NOT_FOUND', 'المسار غير موجود.');
  }
}

export async function handleGameRoutes(
  req: Request,
  url: URL,
  ctx: AppContext,
  server: AppServer,
): Promise<Response | null> {
  const path = url.pathname;

  if (req.method === 'GET' && path === '/api/game/worlds') {
    const auth = requireAuth(req, ctx.db);
    rateLimit(req, server, 'game-worlds', 120, 60 * 1000, auth.user.id);
    return jsonResponse(buildWorldsResponse(ctx.db, auth.user.id));
  }

  const startMatch = /^\/api\/game\/levels\/([^/]+)\/attempts$/.exec(path);
  if (req.method === 'POST' && startMatch) {
    const auth = requireAuth(req, ctx.db);
    rateLimit(req, server, 'game-start', 30, 60 * 1000, auth.user.id);
    const levelId = decodeSegment(startMatch[1] ?? '');
    return jsonResponse({ attempt: startAttempt(ctx.db, auth.user.id, levelId) }, { status: 201 });
  }

  const attemptMatch = /^\/api\/game\/attempts\/([^/]+)(?:\/(answers|finish))?$/.exec(path);
  if (attemptMatch) {
    const auth = requireAuth(req, ctx.db);
    const attemptId = decodeSegment(attemptMatch[1] ?? '');
    const action = attemptMatch[2];

    if (req.method === 'GET' && !action) {
      rateLimit(req, server, 'game-attempt', 120, 60 * 1000, auth.user.id);
      return jsonResponse({ attempt: getAttempt(ctx.db, auth.user.id, attemptId) });
    }

    if (req.method === 'POST' && action === 'answers') {
      rateLimit(req, server, 'game-answer', 180, 60 * 1000, auth.user.id);
      const input = await readJson(req, submitAnswerSchema);
      const outcome = submitAnswer(ctx.db, auth.user.id, attemptId, input.questionKey, input.answer);
      return jsonResponse(outcome);
    }

    if (req.method === 'POST' && action === 'finish') {
      rateLimit(req, server, 'game-finish', 30, 60 * 1000, auth.user.id);
      return jsonResponse(finishAttempt(ctx.db, auth.user.id, attemptId));
    }
  }

  return null;
}
