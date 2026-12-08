import type { z } from 'zod';
import type { AppServer } from './context';
import { clientIp, consumeRateLimit } from './security';

export class HttpError extends Error {
  constructor(
    public readonly status: number,
    public readonly code: string,
    message: string,
    public readonly fields?: Record<string, string>,
  ) {
    super(message);
    this.name = 'HttpError';
  }
}

export function jsonResponse(data: unknown, init: ResponseInit = {}): Response {
  const headers = new Headers(init.headers);
  headers.set('Content-Type', 'application/json; charset=utf-8');
  headers.set('Cache-Control', 'no-store');
  return new Response(JSON.stringify(data), { ...init, headers });
}

export function apiError(
  status: number,
  code: string,
  message: string,
  fields?: Record<string, string>,
): Response {
  return jsonResponse({ error: { code, message, ...(fields ? { fields } : {}) } }, { status });
}

export function errorFromUnknown(error: unknown): Response {
  if (error instanceof HttpError) {
    return apiError(error.status, error.code, error.message, error.fields);
  }
  if (error instanceof SyntaxError) {
    return apiError(400, 'INVALID_JSON', 'محتوى الطلب ليس بصيغة JSON صالحة.');
  }
  console.error('[math-quest] unhandled error:', error);
  return apiError(500, 'INTERNAL', 'حدث خطأ في الخادم. حاول مرة أخرى.');
}

export async function readJson<T extends z.ZodType>(req: Request, schema: T): Promise<z.infer<T>> {
  const contentType = req.headers.get('content-type') ?? '';
  if (!contentType.toLowerCase().includes('application/json')) {
    throw new HttpError(415, 'UNSUPPORTED_MEDIA_TYPE', 'أرسل هذا الطلب بصيغة application/json.');
  }
  const declaredLength = Number(req.headers.get('content-length') ?? '0');
  if (Number.isFinite(declaredLength) && declaredLength > 64 * 1024) {
    throw new HttpError(413, 'PAYLOAD_TOO_LARGE', 'محتوى الطلب كبير جدًا.');
  }
  let body: unknown;
  try {
    body = await req.json();
  } catch {
    throw new HttpError(400, 'INVALID_JSON', 'محتوى الطلب ليس بصيغة JSON صالحة.');
  }
  const parsed = schema.safeParse(body);
  if (!parsed.success) {
    const fields: Record<string, string> = {};
    for (const issue of parsed.error.issues) {
      const key = issue.path.join('.') || 'body';
      if (!fields[key]) fields[key] = issue.message;
    }
    throw new HttpError(400, 'VALIDATION_FAILED', 'تحقق من الحقول المميزة.', fields);
  }
  return parsed.data;
}

export function nowIso(): string {
  return new Date().toISOString();
}

export function daysFromNowIso(days: number): string {
  return new Date(Date.now() + days * 24 * 60 * 60 * 1000).toISOString();
}

export function requireMethod(req: Request, method: string): void {
  if (req.method !== method) {
    throw new HttpError(405, 'METHOD_NOT_ALLOWED', `استخدم ${method} مع هذا المسار.`);
  }
}

export function rateLimit(
  req: Request,
  server: AppServer,
  scope: string,
  limit: number,
  windowMs: number,
  subject?: string,
): void {
  const key = subject ? `${scope}:${subject.toLowerCase()}` : `${scope}:${clientIp(req, server)}`;
  const result = consumeRateLimit(key, limit, windowMs);
  if (!result.allowed) {
    throw new HttpError(
      429,
      'RATE_LIMITED',
      `محاولات كثيرة. انتظر ${result.retryAfter} ثانية ثم حاول مجددًا.`,
    );
  }
}

export function checkOrigin(req: Request): void {
  if (!['POST', 'PATCH', 'PUT', 'DELETE'].includes(req.method)) return;
  if (req.headers.get('x-mq-request') !== '1') {
    throw new HttpError(403, 'CSRF_REJECTED', 'رأس التحقق من الطلب مفقود.');
  }
  const origin = req.headers.get('origin');
  if (origin) {
    let originHost = '';
    try {
      originHost = new URL(origin).host;
    } catch {
      throw new HttpError(403, 'CSRF_REJECTED', 'مصدر الطلب غير صالح.');
    }
    const requestHost = req.headers.get('host') ?? new URL(req.url).host;
    if (originHost !== requestHost) {
      throw new HttpError(403, 'CSRF_REJECTED', 'لا يُسمح بطلبات من مصدر آخر.');
    }
  }
}
