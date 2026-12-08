import type { AvatarId, TitleId } from './catalog';
import type { PublicQuestion } from './game';
import type { PublicUser } from './types';

/** `null` means the player hid their online state in settings. */
export type OnlineState = boolean | null;

export interface PlayerSummary {
  id: string;
  username: string;
  avatar: AvatarId;
  title: TitleId;
  level: number;
  points: number;
  xp: number;
  wins: number;
  losses: number;
}

export interface SocialUser extends PlayerSummary {
  online: OnlineState;
}

export interface FriendView {
  user: SocialUser;
  friendsSince: string;
}

export type FriendRequestDirection = 'incoming' | 'outgoing';

export interface FriendRequestView {
  id: string;
  direction: FriendRequestDirection;
  user: SocialUser;
  createdAt: string;
}

export interface FriendsResponse {
  friends: FriendView[];
  incoming: FriendRequestView[];
  outgoing: FriendRequestView[];
}

export type FriendRelation = 'none' | 'friend' | 'incoming' | 'outgoing';

export interface UserSearchResult {
  user: SocialUser;
  relation: FriendRelation;
}

export interface UserSearchResponse {
  results: UserSearchResult[];
}

export type LeaderboardScope = 'global' | 'friends';

export interface LeaderboardEntry {
  rank: number;
  user: SocialUser;
  isMe: boolean;
}

export interface LeaderboardResponse {
  scope: LeaderboardScope;
  entries: LeaderboardEntry[];
  me: LeaderboardEntry | null;
  totalPlayers: number;
}

export const MATCH_QUESTION_COUNT = 5;
export const MATCH_QUESTION_SECONDS = 20;
export const MATCH_DURATION_MS = MATCH_QUESTION_SECONDS * 1000 * MATCH_QUESTION_COUNT;
export const MATCH_RECONNECT_GRACE_MS = 30 * 1000;
export const MATCH_REWARD_LIMIT_PER_DAY = 5;

export const MATCH_REWARDS = {
  win: { points: 30, xp: 30 },
  draw: { points: 15, xp: 15 },
  loss: { points: 0, xp: 10 },
} as const;

export interface MatchOpponent {
  id: string;
  username: string;
  avatar: AvatarId;
  title: TitleId;
  level: number;
  points: number;
}

export interface AnsweredMatchQuestion {
  key: string;
  answer: string;
  correct: boolean;
  correctAnswer: string;
  explanation: string;
  pointsEarned: number;
}

export interface MatchSetup {
  matchId: string;
  startedAt: string;
  durationMs: number;
  questionMs: number;
  questionDeadline: number;
  serverNow: number;
  opponent: MatchOpponent;
  questions: PublicQuestion[];
}

export interface MatchPlayerState {
  userId: string;
  username: string;
  avatar: AvatarId;
  title: TitleId;
  level: number;
  score: number;
  correctCount: number;
  answeredCount: number;
  finished: boolean;
  connected: boolean;
}

export interface MatchState extends MatchSetup {
  you: MatchPlayerState;
  opponentState: MatchPlayerState;
  myAnswers: AnsweredMatchQuestion[];
  remainingMs: number;
  questionIndex: number;
}

export type MatchOutcome = 'win' | 'loss' | 'draw' | 'abandoned';
export type MatchEndReason = 'score' | 'time' | 'forfeit' | 'timeout' | 'abandoned';

export interface MatchPlayerResult {
  userId: string;
  username: string;
  avatar: AvatarId;
  title: TitleId;
  level: number;
  score: number;
  correctCount: number;
  answeredCount: number;
  totalTimeMs: number;
}

export interface MatchEnd {
  matchId: string;
  outcome: MatchOutcome;
  reason: MatchEndReason;
  you: MatchPlayerResult;
  opponent: MatchPlayerResult;
  pointsAwarded: number;
  xpAwarded: number;
  rewardCapReached: boolean;
  user: PublicUser;
}

export interface MatchHistoryEntry {
  id: string;
  outcome: MatchOutcome;
  reason: MatchEndReason;
  you: MatchPlayerResult;
  opponent: MatchPlayerResult;
  endedAt: string;
  pointsAwarded: number;
  xpAwarded: number;
}

export interface MatchHistoryResponse {
  matches: MatchHistoryEntry[];
}

export type ClientMessage =
  | { type: 'queue:join' }
  | { type: 'queue:leave' }
  | { type: 'match:answer'; matchId: string; questionKey: string; answer: string }
  | { type: 'match:leave'; matchId: string }
  | { type: 'ping' };

export type ServerMessage =
  | { type: 'hello'; userId: string; onlineCount: number }
  | { type: 'queue:joined'; position: number; size: number }
  | { type: 'queue:update'; position: number; size: number }
  | { type: 'queue:left' }
  | { type: 'match:found'; match: MatchSetup }
  | { type: 'match:state'; match: MatchState }
  | {
      type: 'match:question';
      matchId: string;
      questionIndex: number;
      questionDeadline: number;
      serverNow: number;
    }
  | {
      type: 'match:progress';
      matchId: string;
      players: MatchPlayerState[];
      remainingMs: number;
      serverNow: number;
    }
  | {
      type: 'match:answer';
      matchId: string;
      result: AnsweredMatchQuestion;
      score: number;
      answeredCount: number;
      total: number;
      finished: boolean;
      waitingForOpponent: boolean;
      nextIndex: number;
      nextDeadline: number | null;
      serverNow: number;
    }
  | {
      type: 'match:question-timeout';
      matchId: string;
      nextIndex: number;
      nextDeadline: number | null;
      finished: boolean;
      serverNow: number;
    }
  | { type: 'match:end'; matchId: string; end: MatchEnd }
  | { type: 'match:opponent-left'; matchId: string; graceMs: number }
  | { type: 'match:opponent-back'; matchId: string }
  | { type: 'error'; code: string; message: string }
  | { type: 'pong' };
