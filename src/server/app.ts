import { resolve, sep } from 'node:path';
import { config } from './config';
import type { AppContext, AppServer, WsData } from './context';
import { getAuth } from './auth';
import { openDatabase } from './db';
import type { Persistence } from './cloud';
import { apiError, checkOrigin, errorFromUnknown, jsonResponse } from './http';
import { MatchHub } from './match/hub';
import { handleAuthRoutes } from './routes/auth';
import { handleAdminRoutes } from './routes/admin';
import { handleGameRoutes } from './routes/game';
import { handleMatchRoutes } from './routes/matches';
import { handleProfileRoutes } from './routes/profile';
import { handleSocialRoutes } from './routes/social';
import { handleTeacherRoutes } from './routes/teacher';

const SECURITY_HEADERS: Record<string, string> = {
  'X-Content-Type-Options': 'nosniff',
  'X-Frame-Options': 'DENY',
  'Referrer-Policy': 'strict-origin-when-cross-origin',
  'Permissions-Policy': 'camera=(), microphone=(), geolocation=(), payment=()',
  'Cross-Origin-Opener-Policy': 'same-origin',
  'Cross-Origin-Resource-Policy': 'same-origin',
  'Content-Security-Policy':
    "default-src 'self'; script-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data:; font-src 'self'; connect-src 'self'; object-src 'none'; base-uri 'self'; form-action 'self'; frame-ancestors 'none'",
};

function secure(response: Response): Response {
  for (const [key, value] of Object.entries(SECURITY_HEADERS)) {
    response.headers.set(key, value);
  }
  return response;
}

function safePublicPath(publicDir: string, pathname: string): string | null {
  let decoded: string;
  try {
    decoded = decodeURIComponent(pathname);
  } catch {
    return null;
  }
  const full = resolve(publicDir, `.${decoded}`);
  const base = publicDir.endsWith(sep) ? publicDir : publicDir + sep;
  if (full !== publicDir && !full.startsWith(base)) return null;
  return full;
}

async function serveStatic(req: Request, url: URL, ctx: AppContext): Promise<Response> {
  if (req.method !== 'GET' && req.method !== 'HEAD') {
    return new Response('الطريقة غير مسموحة', { status: 405 });
  }
  const indexPath = resolve(ctx.publicDir, 'index.html');
  const pathname = url.pathname;

  if (pathname === '/' || pathname === '/index.html') {
    const index = Bun.file(indexPath);
    if (!(await index.exists())) return new Response('نسخة العميل مفقودة. شغّل: bun run build', { status: 503 });
    return new Response(req.method === 'HEAD' ? null : index, {
      headers: { 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-store' },
    });
  }

  const fullPath = safePublicPath(ctx.publicDir, pathname);
  if (!fullPath) return new Response('غير موجود', { status: 404 });

  const file = Bun.file(fullPath);
  if (await file.exists()) {
    const cache =
      /\.(woff2?|png|jpg|jpeg|svg|webp|ico)$/i.test(fullPath)
        ? 'public, max-age=604800'
        : 'no-cache';
    return new Response(req.method === 'HEAD' ? null : file, {
      headers: { 'Cache-Control': cache },
    });
  }

  const looksLikeAsset = /\.[A-Za-z0-9]+$/.test(pathname);
  if (!looksLikeAsset) {
    const index = Bun.file(indexPath);
    if (await index.exists()) {
      return new Response(req.method === 'HEAD' ? null : index, {
        headers: { 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-store' },
      });
    }
  }
  return new Response('غير موجود', { status: 404 });
}

async function route(req: Request, ctx: AppContext, server: AppServer, hub: MatchHub): Promise<Response> {
  const url = new URL(req.url);
  if (!url.pathname.startsWith('/api/')) {
    return serveStatic(req, url, ctx);
  }

  checkOrigin(req);

  if (req.method === 'GET' && url.pathname === '/api/health') {
    return jsonResponse({ ok: true, service: 'math-quest', version: 1 });
  }

  const adminResponse = await handleAdminRoutes(req, url, ctx, server);
  if (adminResponse) return adminResponse;

  const teacherResponse = await handleTeacherRoutes(req, url, ctx, server);
  if (teacherResponse) return teacherResponse;

  const gameResponse = await handleGameRoutes(req, url, ctx, server);
  if (gameResponse) return gameResponse;

  const socialResponse = await handleSocialRoutes(req, url, ctx, server, hub);
  if (socialResponse) return socialResponse;

  const matchResponse = await handleMatchRoutes(req, url, ctx, server);
  if (matchResponse) return matchResponse;

  const profileResponse = await handleProfileRoutes(req, url, ctx, server);
  if (profileResponse) return profileResponse;

  const authResponse = await handleAuthRoutes(req, url, ctx, server);
  if (authResponse) return authResponse;

  return apiError(404, 'NOT_FOUND', 'المسار غير موجود.');
}

function upgradeWebSocket(req: Request, ctx: AppContext, server: AppServer): Response | null {
  const origin = req.headers.get('origin');
  if (origin) {
    let originHost = '';
    try {
      originHost = new URL(origin).host;
    } catch {
      return apiError(403, 'CSRF_REJECTED', 'مصدر الطلب غير صالح.');
    }
    const requestHost = req.headers.get('host') ?? new URL(req.url).host;
    if (originHost !== requestHost) {
      return apiError(403, 'CSRF_REJECTED', 'لا يُسمح بطلبات من مصدر آخر.');
    }
  }

  const auth = getAuth(req, ctx.db);
  if (!auth) {
    return apiError(401, 'UNAUTHORIZED', 'يرجى تسجيل الدخول للمتابعة.');
  }

  const data: WsData = { userId: auth.user.id, sessionId: auth.session.id };
  const upgraded = server.upgrade(req, { data });
  return upgraded ? null : apiError(400, 'UPGRADE_FAILED', 'تعذّر بدء الاتصال المباشر.');
}

export interface StartServerOptions {
  cloud?: Persistence & { db: ReturnType<typeof openDatabase> };
  dbPath?: string;
  publicDir?: string;
  port?: number;
  hostname?: string;
  sessionTtlDays?: number;
  ownerBootstrapSecret?: string;
}

export interface RunningServer {
  server: AppServer;
  db: ReturnType<typeof openDatabase>;
  hub: MatchHub;
  stop: () => void;
}

export function startServer(options: StartServerOptions = {}): RunningServer {
  const dbPath = options.dbPath ?? config.dbPath;
  const cloud = options.cloud;
  const db = cloud?.db ?? openDatabase(dbPath);
  const ctx: AppContext = {
    db,
    publicDir: options.publicDir ?? config.publicDir,
    sessionTtlDays: options.sessionTtlDays ?? config.sessionTtlDays,
    ownerBootstrapSecret: options.ownerBootstrapSecret ?? process.env.MATHQUEST_OWNER_BOOTSTRAP_SECRET,
  };
  const hub = new MatchHub({ db }, cloud?.flush);
  const unavailable = () => secure(apiError(503, 'STORAGE_UNAVAILABLE', 'التخزين غير متاح مؤقتًا.'));

  const server: AppServer = Bun.serve<WsData>({
    port: options.port ?? config.port,
    hostname: options.hostname ?? config.host,
    async fetch(req, srv) {
      if (cloud?.failed()) return unavailable();
      const path = new URL(req.url).pathname;
      let response: Response;
      try {
        if (path === '/ws') {
          const failure = upgradeWebSocket(req, ctx, srv);
          if (failure) return secure(failure);
          return undefined;
        }
        response = await route(req, ctx, srv, hub);
      } catch (error) {
        response = errorFromUnknown(error);
      }
      if (cloud && path.startsWith('/api/') && path !== '/api/health') {
        try { await cloud.flush(); } catch { return unavailable(); }
      }
      return secure(response);
    },
    websocket: {
      open(ws) {
        hub.connect(ws);
      },
      message(ws, message) {
        if (cloud?.failed()) return ws.close(1011);
        hub.handleMessage(ws, message);
      },
      close(ws) {
        hub.disconnect(ws);
      },
    },
    error(error) {
      console.error('[math-quest] server error:', error);
      return secure(apiError(500, 'INTERNAL', 'حدث خطأ في الخادم.'));
    },
  });

  return {
    server,
    db,
    hub,
    stop: () => {
      hub.close();
      server.stop(true);
      if (!cloud) db.close();
    },
  };
}
