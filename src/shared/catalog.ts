export const AVATARS = [
  { id: 'ember', name: 'جمرة', glyph: 'flame', from: '#ffb26b', to: '#b93a1f' },
  { id: 'tide', name: 'موج', glyph: 'wave', from: '#67e8f9', to: '#1d4ed8' },
  { id: 'verdant', name: 'ورق', glyph: 'leaf', from: '#86efac', to: '#047857' },
  { id: 'storm', name: 'عاصفة', glyph: 'bolt', from: '#c4b5fd', to: '#5b21b6' },
  { id: 'frost', name: 'صقيع', glyph: 'snow', from: '#dbeafe', to: '#2563eb' },
  { id: 'solar', name: 'شمس', glyph: 'sun', from: '#fde68a', to: '#b45309' },
  { id: 'void', name: 'قمر', glyph: 'moon', from: '#a5b4fc', to: '#1e1b4b' },
  { id: 'blossom', name: 'زهرة', glyph: 'blossom', from: '#fbcfe8', to: '#9d174d' },
] as const;

export type AvatarId = (typeof AVATARS)[number]['id'];
export const DEFAULT_AVATAR: AvatarId = 'ember';
export const AVATAR_IDS = AVATARS.map((a) => a.id);
export function isAvatarId(value: unknown): value is AvatarId {
  return typeof value === 'string' && AVATAR_IDS.includes(value as AvatarId);
}

export const TITLES = [
  { id: 'apprentice', name: 'مبتدئ', rarity: 'عادي' },
  { id: 'numerist', name: 'عاشق الأرقام', rarity: 'عادي' },
  { id: 'runeseeker', name: 'باحث الرموز', rarity: 'نادر' },
  { id: 'weaver', name: 'حائك الأرقام', rarity: 'نادر' },
  { id: 'cartographer', name: 'رسّام خرائط النجوم', rarity: 'ملحمي' },
] as const;

export type TitleId = (typeof TITLES)[number]['id'];
export const DEFAULT_TITLE: TitleId = 'apprentice';
export const TITLE_IDS = TITLES.map((t) => t.id);
export function isTitleId(value: unknown): value is TitleId {
  return typeof value === 'string' && TITLE_IDS.includes(value as TitleId);
}

export const RESERVED_USERNAMES = new Set([
  'admin',
  'administrator',
  'moderator',
  'teacher',
  'system',
  'mathquest',
  'math-quest',
  'support',
  'staff',
  'root',
  'owner',
  'kosay',
  'null',
  'undefined',
]);

export const USERNAME_MIN = 3;
export const USERNAME_MAX = 20;
export const PASSWORD_MIN = 8;
export const PASSWORD_MAX = 128;
