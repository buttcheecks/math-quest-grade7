import type { AppServer } from '../context';
import type { AppContext } from '../context';
import type { MatchHub } from '../match/hub';
import { requireAuth } from '../auth';
import { HttpError, jsonResponse, rateLimit, readJson } from '../http';
import {
  leaderboard,
  listFriendRequests,
  listFriends,
  removeFriend,
  respondToFriendRequest,
  searchUsers,
  sendFriendRequest,
  type LeaderboardRow,
} from '../repositories/social';
import { getSettings } from '../repositories/users';
import { progressionFromXp } from '../../shared/leveling';
import type { LeaderboardScope, OnlineState } from '../../shared/social';
import { friendRequestSchema } from '../validation';

function decodeSegment(value: string): string {
  try {
    return decodeURIComponent(value);
  } catch {
    throw new HttpError(404, 'NOT_FOUND', 'المسار غير موجود.');
  }
}

function presence(ctx: AppContext, hub: MatchHub, userId: string): OnlineState {
  const settings = getSettings(ctx.db, userId);
  if (settings.show_online !== 1) return null;
  return hub.isOnline(userId);
}

function parseScope(value: string | null): LeaderboardScope {
  if (value === 'friends') return 'friends';
  if (value === 'global' || value === null || value === '') return 'global';
  throw new HttpError(400, 'INVALID_SCOPE', 'نطاق لوحة الصدارة غير صالح.');
}

export async function handleSocialRoutes(
  req: Request,
  url: URL,
  ctx: AppContext,
  server: AppServer,
  hub: MatchHub,
): Promise<Response | null> {
  const path = url.pathname;

  if (req.method === 'GET' && path === '/api/social/friends') {
    const auth = requireAuth(req, ctx.db);
    rateLimit(req, server, 'social-friends', 120, 60 * 1000, auth.user.id);
    const friends = listFriends(ctx.db, auth.user.id).map((friend) => ({
      ...friend,
      user: { ...friend.user, online: presence(ctx, hub, friend.user.id) },
    }));
    const requests = listFriendRequests(ctx.db, auth.user.id);
    return jsonResponse({
      friends,
      incoming: requests.incoming.map((request) => ({
        ...request,
        user: { ...request.user, online: presence(ctx, hub, request.user.id) },
      })),
      outgoing: requests.outgoing.map((request) => ({
        ...request,
        user: { ...request.user, online: presence(ctx, hub, request.user.id) },
      })),
    });
  }

  if (req.method === 'GET' && path === '/api/social/users') {
    const auth = requireAuth(req, ctx.db);
    rateLimit(req, server, 'social-search', 40, 60 * 1000, auth.user.id);
    const query = (url.searchParams.get('q') ?? '').trim();
    if (query.length < 2) {
      return jsonResponse({ results: [] });
    }
    if (query.length > 30) {
      throw new HttpError(400, 'QUERY_TOO_LONG', 'نص البحث طويل جدًا.');
    }
    const results = searchUsers(ctx.db, auth.user.id, query).map((row) => ({
      user: {
        id: row.id,
        username: row.username,
        avatar: row.avatar,
        title: row.title,
        level: progressionFromXp(row.xp).level,
        points: row.points,
        xp: row.xp,
        wins: row.wins,
        losses: row.losses,
        online: presence(ctx, hub, row.id),
      },
      relation: row.relation,
    }));
    return jsonResponse({ results });
  }

  if (req.method === 'POST' && path === '/api/social/friends/requests') {
    const auth = requireAuth(req, ctx.db);
    rateLimit(req, server, 'social-request', 20, 60 * 1000, auth.user.id);
    const input = await readJson(req, friendRequestSchema);
    const outcome = sendFriendRequest(ctx.db, auth.user.id, input.username);
    return jsonResponse(outcome, { status: 201 });
  }

  const respondMatch = /^\/api\/social\/friends\/requests\/([^/]+)\/(accept|decline)$/.exec(path);
  if (req.method === 'POST' && respondMatch) {
    const auth = requireAuth(req, ctx.db);
    rateLimit(req, server, 'social-respond', 40, 60 * 1000, auth.user.id);
    const requestId = decodeSegment(respondMatch[1] ?? '');
    respondToFriendRequest(ctx.db, auth.user.id, requestId, respondMatch[2] === 'accept');
    return jsonResponse({ ok: true });
  }

  const friendMatch = /^\/api\/social\/friends\/([^/]+)$/.exec(path);
  if (req.method === 'DELETE' && friendMatch) {
    const auth = requireAuth(req, ctx.db);
    rateLimit(req, server, 'social-remove', 40, 60 * 1000, auth.user.id);
    removeFriend(ctx.db, auth.user.id, decodeSegment(friendMatch[1] ?? ''));
    return new Response(null, { status: 204 });
  }

  if (req.method === 'GET' && path === '/api/social/leaderboard') {
    const auth = requireAuth(req, ctx.db);
    rateLimit(req, server, 'social-leaderboard', 60, 60 * 1000, auth.user.id);
    const scope = parseScope(url.searchParams.get('scope'));
    const board = leaderboard(ctx.db, auth.user.id, scope, 50);
    const decorate = (entry: LeaderboardRow) => ({
      rank: entry.rank,
      isMe: entry.summary.id === auth.user.id,
      user: { ...entry.summary, online: presence(ctx, hub, entry.summary.id) },
    });
    return jsonResponse({
      scope,
      entries: board.rows.map(decorate),
      me: board.me ? decorate(board.me) : null,
      totalPlayers: board.totalPlayers,
    });
  }

  return null;
}
