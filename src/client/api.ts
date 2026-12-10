export class ApiError extends Error {
  constructor(
    public readonly status: number,
    public readonly code: string,
    message: string,
    public readonly fields?: Record<string, string>,
  ) {
    super(message);
    this.name = 'ApiError';
  }
}

const ERROR_COPY: Record<string, string> = {
  NETWORK: 'Could not reach the server. Check your connection and try again.',
  ERROR: 'Something went wrong. Please try again.',
  INTERNAL: 'A server error occurred. Please try again.',
  UPGRADE_FAILED: 'Could not start the live connection. Please try again.',
  INVALID_JSON: 'The request body is not valid JSON.',
  UNSUPPORTED_MEDIA_TYPE: 'Send this request as application/json.',
  PAYLOAD_TOO_LARGE: 'The request is too large.',
  VALIDATION_FAILED: 'Check the highlighted fields.',
  METHOD_NOT_ALLOWED: 'This request method is not allowed for this address.',
  RATE_LIMITED: 'Too many attempts. Wait {seconds} seconds and try again.',
  CSRF_REJECTED: 'This request could not be verified. Refresh the page and try again.',
  UNAUTHORIZED: 'Please sign in to continue.',
  USERNAME_TAKEN: 'That username is already taken.',
  INVALID_CREDENTIALS: 'The username or password is incorrect.',
  ACCOUNT_DISABLED: 'This account has been disabled.',
  INVALID_RECOVERY: 'The username or recovery code is incorrect.',
  SAME_PASSWORD: 'Choose a different password.',
  WRONG_PASSWORD: 'The current password is incorrect.',
  NOT_FOUND: 'This item could not be found.',
  INVALID_SCOPE: 'That leaderboard filter is not valid.',
  QUERY_TOO_LONG: 'The search text is too long.',
  USER_NOT_FOUND: 'No player has that username.',
  FRIEND_SELF: 'You cannot send a friend request to yourself.',
  ALREADY_FRIENDS: 'You are already friends.',
  REQUEST_ALREADY_SENT: 'You have already sent a request. It is waiting for approval.',
  REQUEST_NOT_FOUND: 'That friend request could not be found.',
  FRIEND_NOT_FOUND: 'That player is not on your friends list.',
  BAD_MESSAGE: 'The message was invalid. Please try again.',
  ALREADY_IN_MATCH: 'You are already in a match.',
  MATCH_NOT_FOUND: 'That match could not be found.',
  MATCH_FINISHED: 'This match has ended.',
  MATCH_PAUSED: 'The match is paused while waiting for the other player.',
  MATCH_ENDED: 'The match time has ended.',
  QUESTION_EXPIRED: 'Time for this question has expired.',
  OUT_OF_ORDER: 'Answer the current question first.',
  EMPTY_ANSWER: 'Enter your answer first.',
  LEVEL_NOT_FOUND: 'That level could not be found.',
  ATTEMPT_NOT_FOUND: 'That attempt could not be found.',
  LEVEL_LOCKED: 'Complete the previous level to unlock this one.',
  ATTEMPT_COMPLETE: 'This attempt is already complete.',
  QUESTION_NOT_FOUND: 'That question could not be found.',
  ALREADY_ANSWERED: 'This question has already been answered.',
};

const VALIDATION_COPY: Record<string, string> = {
  'ابدأ بحرف؛ واستخدم الحروف والأرقام والشرطة السفلية فقط.': 'Start with a letter; use only letters, numbers, and underscores.',
  'اسم المستخدم هذا محجوز.': 'That username is reserved.',
  'يجب أن تحتوي كلمة المرور على حرف ورقم.': 'Password must contain a letter and a number.',
  'أدخل اسم المستخدم.': 'Enter a username.',
  'أدخل كلمة المرور.': 'Enter a password.',
  'أدخل كود الاسترداد.': 'Enter a recovery code.',
  'كود الاسترداد غير صالح.': 'That recovery code is not valid.',
  'أدخل كلمة المرور الحالية.': 'Enter your current password.',
  'أدخل كلمة المرور للمتابعة.': 'Enter your password to continue.',
  'اختر شخصية صالحة.': 'Choose a valid avatar.',
  'اختر لقبًا صالحًا.': 'Choose a valid title.',
  'اختر إعدادًا واحدًا على الأقل للتحديث.': 'Choose at least one setting to update.',
  'حدّد السؤال.': 'Select a question.',
  'اكتب إجابتك أولًا.': 'Enter your answer first.',
  'الإجابة طويلة جدًا.': 'The answer is too long.',
};

function preferredLanguage(): 'ar' | 'en' {
  try {
    return typeof localStorage !== 'undefined' && localStorage.getItem('mq-language') === 'en' ? 'en' : 'ar';
  } catch {
    return 'ar';
  }
}

function localizedMessage(code: string, message: string, language: 'ar' | 'en' = preferredLanguage()): string {
  if (language !== 'en') return message;
  const template = code === 'VALIDATION_FAILED' ? undefined : ERROR_COPY[code];
  if (template) {
    const retry = message.match(/(\d+)\s*ثانية/);
    return template.replace('{seconds}', retry?.[1] ?? 'a few');
  }
  const validation = VALIDATION_COPY[message];
  if (validation) return validation;
  const length = message.match(/^اسم المستخدم يجب ألا يقل عن (\d+) أحرف\.?$/);
  if (length) return `Username must be at least ${length[1]} characters.`;
  const maxUsername = message.match(/^اسم المستخدم يجب ألا يزيد عن (\d+) حرفًا\.?$/);
  if (maxUsername) return `Username must be no more than ${maxUsername[1]} characters.`;
  const minPassword = message.match(/^كلمة المرور يجب ألا تقل عن (\d+) أحرف\.?$/);
  if (minPassword) return `Password must be at least ${minPassword[1]} characters.`;
  const maxPassword = message.match(/^كلمة المرور يجب ألا تزيد عن (\d+) حرفًا\.?$/);
  if (maxPassword) return `Password must be no more than ${maxPassword[1]} characters.`;
  return ERROR_COPY.ERROR;
}

export function localizeServerError(code: string, message: string, language: 'ar' | 'en'): string {
  return localizedMessage(code, message, language);
}

function localizedFields(fields?: Record<string, string>): Record<string, string> | undefined {
  if (!fields || preferredLanguage() !== 'en') return fields;
  return Object.fromEntries(Object.entries(fields).map(([key, value]) => [key, localizedMessage('VALIDATION_FAILED', value)]));
}

type RequestOptions = {
  method?: 'GET' | 'POST' | 'PATCH' | 'PUT' | 'DELETE';
  body?: unknown;
  headers?: Record<string, string>;
};

export async function api<T>(path: string, options: RequestOptions = {}): Promise<T> {
  const headers: Record<string, string> = { 'X-MQ-Request': '1', ...options.headers };
  if (options.body !== undefined) headers['Content-Type'] = 'application/json';

  let response: Response;
  try {
    response = await fetch(path, {
      method: options.method ?? 'GET',
      headers,
      credentials: 'same-origin',
      body: options.body === undefined ? undefined : JSON.stringify(options.body),
    });
  } catch {
    throw new ApiError(0, 'NETWORK', localizedMessage('NETWORK', 'تعذّر الوصول إلى الخادم. تحقق من اتصالك وحاول مرة أخرى.'));
  }

  if (response.status === 204) return undefined as T;

  let data: unknown = null;
  try {
    data = await response.json();
  } catch {
    data = null;
  }

  if (!response.ok) {
    const body = data as { error?: { code?: string; message?: string; fields?: Record<string, string> } } | null;
    throw new ApiError(
      response.status,
      body?.error?.code ?? 'ERROR',
      localizedMessage(body?.error?.code ?? 'ERROR', body?.error?.message ?? 'حدث خطأ ما. حاول مرة أخرى.'),
      localizedFields(body?.error?.fields),
    );
  }

  return data as T;
}

export function errorMessage(error: unknown): string {
  if (error instanceof ApiError) return error.message;
  if (error instanceof Error) return localizedMessage('ERROR', error.message);
  return localizedMessage('ERROR', 'حدث خطأ ما. حاول مرة أخرى.');
}

export function formatDate(iso: string, withTimeOrLocale: boolean | 'ar' | 'en' = false, locale = 'ar'): string {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return '—';
  const withTime = typeof withTimeOrLocale === 'boolean' ? withTimeOrLocale : false;
  const resolvedLocale = typeof withTimeOrLocale === 'string' ? withTimeOrLocale : locale;
  return new Intl.DateTimeFormat(resolvedLocale === 'en' ? 'en' : 'ar', {
    dateStyle: 'medium',
    ...(withTime ? { timeStyle: 'short' } : {}),
  }).format(date);
}

export function timeAgo(iso: string, locale: 'ar' | 'en' = 'ar'): string {
  const then = new Date(iso).getTime();
  if (Number.isNaN(then)) return '—';
  const seconds = Math.round((Date.now() - then) / 1000);
  if (locale === 'en') {
    if (seconds < 45) return 'just now';
    if (seconds < 3600) return `${Math.round(seconds / 60)} min ago`;
    if (seconds < 86400) return `${Math.round(seconds / 3600)} hr ago`;
    if (seconds < 604800) return `${Math.round(seconds / 86400)} days ago`;
    return formatDate(iso, locale);
  }
  if (seconds < 45) return 'الآن';
  if (seconds < 3600) return `قبل ${Math.round(seconds / 60)} دقيقة`;
  if (seconds < 86400) return `قبل ${Math.round(seconds / 3600)} ساعة`;
  if (seconds < 604800) return `قبل ${Math.round(seconds / 86400)} يوم`;
  return formatDate(iso);
}

export function downloadText(filename: string, content: string): void {
  const blob = new Blob([content], { type: 'text/plain;charset=utf-8' });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = filename;
  document.body.appendChild(link);
  link.click();
  link.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

export async function copyText(value: string): Promise<boolean> {
  try {
    if (navigator.clipboard?.writeText) {
      await navigator.clipboard.writeText(value);
      return true;
    }
  } catch {
    // Fall through to the legacy path for non-secure contexts (e.g. LAN HTTP).
  }
  try {
    const textarea = document.createElement('textarea');
    textarea.value = value;
    textarea.setAttribute('readonly', '');
    textarea.style.position = 'fixed';
    textarea.style.opacity = '0';
    document.body.appendChild(textarea);
    textarea.select();
    const copied = document.execCommand('copy');
    textarea.remove();
    return copied;
  } catch {
    return false;
  }
}
