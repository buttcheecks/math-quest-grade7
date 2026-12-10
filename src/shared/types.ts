import type { AvatarId, TitleId } from './catalog';

export type Role = 'student' | 'teacher' | 'owner';

export interface PublicUser {
  id: string;
  username: string;
  role: Role;
  avatar: AvatarId;
  title: TitleId;
  points: number;
  xp: number;
  level: number;
  xpIntoLevel: number;
  xpForNext: number;
  progress: number;
  streak: number;
  totalAnswered: number;
  totalCorrect: number;
  accuracy: number | null;
  wins: number;
  losses: number;
  createdAt: string;
}

export interface PlayerSettings {
  language: 'ar' | 'en';
  soundEnabled: boolean;
  musicEnabled: boolean;
  reducedMotion: boolean;
  showOnline: boolean;
}

export interface SessionInfo {
  id: string;
  createdAt: string;
  lastSeenAt: string;
  userAgent: string | null;
  current: boolean;
}

export interface MeResponse {
  user: PublicUser;
  settings: PlayerSettings;
  recoveryCodesRemaining: number;
  activeSessions: number;
}

export interface ApiErrorBody {
  error: {
    code: string;
    message: string;
    fields?: Record<string, string>;
  };
}
