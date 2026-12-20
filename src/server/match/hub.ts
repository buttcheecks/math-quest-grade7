import type { Database } from 'bun:sqlite';
import type { ServerWebSocket } from 'bun';
import {
  MATCH_QUESTION_COUNT,
  MATCH_QUESTION_SECONDS,
  MATCH_RECONNECT_GRACE_MS,
  MATCH_REWARD_LIMIT_PER_DAY,
  MATCH_REWARDS,
  type AnsweredMatchQuestion,
  type ClientMessage,
  type MatchEnd,
  type MatchEndReason,
  type MatchOpponent,
  type MatchOutcome,
  type MatchPlayerResult,
  type MatchPlayerState,
  type MatchSetup,
  type MatchState,
  type PlayerSummary,
  type ServerMessage,
} from '../../shared/social';
import { progressionFromXp } from '../../shared/leveling';
import { answersMatch } from '../game/answers';
import { buildMatchQuestions, createSeed, type GeneratedQuestion } from '../game/questions';
import type { WsData } from '../context';
import { consumeRateLimit } from '../security';
import { getSettings, findUserById, serializeUser } from '../repositories/users';
import {
  abandonMatch,
  countMatchRewardsToday,
  createMatchRecord,
  finalizeMatch,
  getMatch,
  recordMatchAnswer,
} from '../repositories/matches';
import { listFriendIds } from '../repositories/social';

interface RuntimePlayer {
  userId: string;
  summary: PlayerSummary;
  socket: ServerWebSocket<WsData> | null;
  score: number;
  correctCount: number;
  answeredCount: number;
  totalTimeMs: number;
  questionIndex: number;
  questionStartedAt: number;
  questionDeadline: number;
  answers: AnsweredMatchQuestion[];
  answeredKeys: Set<string>;
  finished: boolean;
  connected: boolean;
  pendingAnswer: AnsweredMatchQuestion | null;
}

interface RuntimeMatch {
  id: string;
  questions: GeneratedQuestion[];
  questionMap: Map<string, GeneratedQuestion>;
  startedAt: number;
  startedAtIso: string;
  durationMs: number;
  questionMs: number;
  players: Map<string, RuntimePlayer>;
  timer: ReturnType<typeof setTimeout> | null;
  questionTimer: ReturnType<typeof setTimeout> | null;
  graceTimers: Map<string, ReturnType<typeof setTimeout>>;
  finished: boolean;
  questionIndex: number;
  questionStartedAt: number;
  questionDeadline: number;
  matchDeadline: number;
  pausedAt: number | null;
}

export interface MatchHubOptions {
  db: Database;
  durationMs?: number;
  graceMs?: number;
  questionMs?: number;
}

function publicQuestion(question: GeneratedQuestion) {
  return {
    key: question.key,
    index: question.index,
    total: question.total,
    prompt: question.prompt,
    kind: question.kind,
    options: question.options,
    points: question.points,
    topic: question.topic,
    difficulty: question.difficulty,
  };
}

export class MatchHub {
  private readonly db: Database;
  private readonly durationMs: number;
  private readonly questionMs: number;
  private readonly graceMs: number;
  private readonly sockets = new Map<string, ServerWebSocket<WsData>>();
  private readonly queue: string[] = [];
  private readonly matches = new Map<string, RuntimeMatch>();
  private readonly activeByUser = new Map<string, string>();
  private closing = false;

  constructor(options: MatchHubOptions, private readonly flush?: () => Promise<void>) {
    this.db = options.db;
    this.questionMs = options.questionMs ?? MATCH_QUESTION_SECONDS * 1000;
    this.durationMs = options.durationMs ?? this.questionMs * MATCH_QUESTION_COUNT;
    this.graceMs = options.graceMs ?? MATCH_RECONNECT_GRACE_MS;
  }

  isOnline(userId: string): boolean {
    return this.sockets.has(userId);
  }

  onlineCount(): number {
    return this.sockets.size;
  }

  connect(ws: ServerWebSocket<WsData>): void {
    const userId = ws.data.userId;
    const previous = this.sockets.get(userId);
    if (previous && previous !== ws) {
      try {
        previous.close(4001, 'SESSION_REPLACED');
      } catch {
        // The old socket may already be closing.
      }
    }
    this.sockets.set(userId, ws);
    this.send(ws, { type: 'hello', userId, onlineCount: this.sockets.size });

    const match = this.matchFor(userId);
    if (!match) return;
    const player = match.players.get(userId);
    if (!player) return;
    player.socket = ws;
    player.connected = true;
    const timer = match.graceTimers.get(userId);
    if (timer) {
      clearTimeout(timer);
      match.graceTimers.delete(userId);
    }
    if (match.pausedAt !== null && [...match.players.values()].every((candidate) => candidate.connected)) {
      const pausedFor = Date.now() - match.pausedAt;
      match.questionStartedAt += pausedFor;
      match.questionDeadline += pausedFor;
      match.matchDeadline += pausedFor;
      for (const candidate of match.players.values()) {
        candidate.questionStartedAt += pausedFor;
        candidate.questionDeadline += pausedFor;
      }
      match.pausedAt = null;
      match.timer = setTimeout(() => this.finish(match, 'timeout'), Math.max(0, match.matchDeadline - Date.now()));
      this.startQuestionTimer(match);
      this.broadcast(match, { type: 'match:question-timeout', matchId: match.id, nextIndex: match.questionIndex, nextDeadline: match.questionDeadline, finished: false, serverNow: Date.now() });
    }
    this.send(ws, { type: 'match:state', match: this.stateView(match, player) });
    this.broadcast(match, { type: 'match:opponent-back', matchId: match.id });
    this.broadcastProgress(match);
  }

  disconnect(ws: ServerWebSocket<WsData>): void {
    const userId = ws.data.userId;
    if (this.sockets.get(userId) !== ws) return;
    this.sockets.delete(userId);
    this.queueRemove(userId);
    this.broadcastQueue();

    const match = this.matchFor(userId);
    if (!match) return;
    const player = match.players.get(userId);
    if (!player || player.finished) return;
    player.connected = false;
    player.socket = null;
    if (match.pausedAt === null) {
      match.pausedAt = Date.now();
      if (match.timer) clearTimeout(match.timer);
      match.timer = null;
      this.clearQuestionTimer(match);
    }
    this.broadcastProgress(match);
    this.broadcast(match, { type: 'match:opponent-left', matchId: match.id, graceMs: this.graceMs });

    const existing = match.graceTimers.get(userId);
    if (existing) clearTimeout(existing);
    const timer = setTimeout(() => {
      match.graceTimers.delete(userId);
      this.handleGraceExpired(match, userId);
    }, this.graceMs);
    match.graceTimers.set(userId, timer);
  }

  handleMessage(ws: ServerWebSocket<WsData>, raw: string | Buffer): void {
    const userId = ws.data.userId;
    let message: ClientMessage;
    try {
      const text = typeof raw === 'string' ? raw : raw.toString('utf8');
      message = JSON.parse(text) as ClientMessage;
    } catch {
      this.sendError(ws, 'BAD_MESSAGE', 'تعذّر قراءة الرسالة.');
      return;
    }
    if (!message || typeof message !== 'object' || typeof message.type !== 'string') {
      this.sendError(ws, 'BAD_MESSAGE', 'تعذّر قراءة الرسالة.');
      return;
    }

    switch (message.type) {
      case 'ping':
        this.send(ws, { type: 'pong' });
        return;
      case 'queue:join': {
        if (!this.allow(userId, 'ws-queue', 20, 60_000)) return;
        this.joinQueue(userId);
        return;
      }
      case 'queue:leave':
        this.queueRemove(userId);
        this.broadcastQueue();
        this.send(ws, { type: 'queue:left' });
        return;
      case 'match:answer': {
        if (
          typeof message.matchId !== 'string' ||
          typeof message.questionKey !== 'string' ||
          typeof message.answer !== 'string'
        ) {
          this.sendError(ws, 'BAD_MESSAGE', 'بيانات الإجابة غير صالحة.');
          return;
        }
        if (!this.allow(userId, 'ws-answer', 90, 60_000)) return;
        this.answer(userId, message.matchId, message.questionKey, message.answer);
        return;
      }
      case 'match:leave': {
        if (typeof message.matchId !== 'string') {
          this.sendError(ws, 'BAD_MESSAGE', 'معرّف المباراة غير صالح.');
          return;
        }
        this.leaveMatch(userId, message.matchId);
        return;
      }
      default:
        this.sendError(ws, 'BAD_MESSAGE', 'نوع الرسالة غير معروف.');
    }
  }

  close(): void {
    this.closing = true;
    for (const match of this.matches.values()) {
      match.finished = true;
      if (match.timer) clearTimeout(match.timer);
      this.clearQuestionTimer(match);
      for (const timer of match.graceTimers.values()) clearTimeout(timer);
      abandonMatch(this.db, match.id);
    }
    this.matches.clear();
    this.activeByUser.clear();
    this.queue.length = 0;
    this.sockets.clear();
  }

  private allow(userId: string, scope: string, limit: number, windowMs: number): boolean {
    const result = consumeRateLimit(`${scope}:${userId.toLowerCase()}`, limit, windowMs);
    if (result.allowed) return true;
    const socket = this.sockets.get(userId);
    if (socket) {
      this.sendError(socket, 'RATE_LIMITED', `محاولات كثيرة. انتظر ${result.retryAfter} ثانية ثم حاول مجددًا.`);
    }
    return false;
  }

  private matchFor(userId: string): RuntimeMatch | null {
    const matchId = this.activeByUser.get(userId);
    if (!matchId) return null;
    const match = this.matches.get(matchId);
    if (!match || match.finished) return null;
    return match;
  }

  private profile(userId: string): { summary: PlayerSummary; showOnline: boolean } | null {
    const row = findUserById(this.db, userId);
    if (!row || row.is_disabled === 1) return null;
    return {
      summary: {
        id: row.id,
        username: row.username,
        avatar: row.avatar as PlayerSummary['avatar'],
        title: row.title as PlayerSummary['title'],
        level: progressionFromXp(row.xp).level,
        points: row.points,
        xp: row.xp,
        wins: row.wins,
        losses: row.losses,
      },
      showOnline: getSettings(this.db, userId).show_online === 1,
    };
  }

  private joinQueue(userId: string): void {
    if (this.closing) return;
    const socket = this.sockets.get(userId);
    if (!socket) return;
    if (this.activeByUser.has(userId)) {
      this.sendError(socket, 'ALREADY_IN_MATCH', 'أنت داخل مباراة الآن.');
      return;
    }
    if (!this.queue.includes(userId)) {
      this.queue.push(userId);
      this.broadcastQueue();
    }
    this.send(socket, {
      type: 'queue:joined',
      position: this.queue.indexOf(userId) + 1,
      size: this.queue.length,
    });
    this.pairQueued();
  }

  private queueRemove(userId: string): void {
    const index = this.queue.indexOf(userId);
    if (index >= 0) this.queue.splice(index, 1);
  }

  private pairQueued(): void {
    while (this.queue.length >= 2) {
      const first = this.queue.shift() as string;
      if (!this.sockets.has(first) || this.activeByUser.has(first)) continue;
      let secondIndex = this.queue.findIndex(
        (candidate) => candidate !== first && this.sockets.has(candidate) && !this.activeByUser.has(candidate),
      );
      if (secondIndex === -1) {
        this.queue.unshift(first);
        break;
      }
      const second = this.queue.splice(secondIndex, 1)[0] as string;
      if (!this.createMatch(first, second)) {
        this.queue.unshift(first, second);
        break;
      }
    }
    this.broadcastQueue();
  }

  private createMatch(userA: string, userB: string): boolean {
    const profileA = this.profile(userA);
    const profileB = this.profile(userB);
    const socketA = this.sockets.get(userA);
    const socketB = this.sockets.get(userB);
    if (!profileA || !profileB || !socketA || !socketB) return false;

    const seed = createSeed();
    const questions = buildMatchQuestions(seed, MATCH_QUESTION_COUNT);
    const id = createMatchRecord(this.db, [userA, userB], seed, questions);
    const startedAt = Date.now();
    const match: RuntimeMatch = {
      id,
      questions,
      questionMap: new Map(questions.map((question) => [question.key, question])),
      startedAt,
      startedAtIso: new Date(startedAt).toISOString(),
      durationMs: this.durationMs,
      questionMs: this.questionMs,
      players: new Map(),
      timer: null,
      graceTimers: new Map(),
      finished: false,
      questionIndex: 0,
      questionStartedAt: startedAt,
      questionDeadline: startedAt + this.questionMs,
      matchDeadline: startedAt + this.durationMs,
      pausedAt: null,
      questionTimer: null,
    };
    for (const [userId, profile, socket] of [
      [userA, profileA, socketA],
      [userB, profileB, socketB],
    ] as const) {
      match.players.set(userId, {
        userId,
        summary: profile.summary,
        socket,
        score: 0,
        correctCount: 0,
        answeredCount: 0,
        totalTimeMs: 0,
        questionIndex: 0,
        questionStartedAt: startedAt,
        questionDeadline: startedAt + this.questionMs,
        answers: [],
        answeredKeys: new Set(),
        finished: false,
        connected: true,
        pendingAnswer: null,
      });
      this.activeByUser.set(userId, id);
    }
    this.matches.set(id, match);
    match.timer = setTimeout(() => this.finish(match, 'timeout'), this.durationMs);

    this.send(socketA, { type: 'match:found', match: this.setupView(match, userA) });
    this.send(socketB, { type: 'match:found', match: this.setupView(match, userB) });
    this.startQuestionTimer(match);
    return true;
  }

  private answer(userId: string, matchId: string, questionKey: string, rawAnswer: string): void {
    const match = this.matches.get(matchId);
    const player = match?.players.get(userId);
    const socket = this.sockets.get(userId);
    if (!match || !player || !socket) {
      this.sendError(socket ?? this.sockets.get(userId), 'MATCH_NOT_FOUND', 'هذه المباراة غير موجودة.');
      return;
    }
    if (match.finished) {
      this.sendError(socket, 'MATCH_FINISHED', 'انتهت هذه المباراة.');
      return;
    }
    if (match.pausedAt !== null) {
      this.sendError(socket, 'MATCH_PAUSED', 'المباراة متوقفة مؤقتًا حتى عودة اللاعب الآخر.');
      return;
    }
    if (Date.now() >= match.matchDeadline) {
      this.finish(match, 'timeout');
      this.sendError(socket, 'MATCH_ENDED', 'انتهى وقت المباراة.');
      return;
    }
    if (Date.now() >= match.questionDeadline) {
      this.handleQuestionTimeout(match);
      this.sendError(socket, 'QUESTION_EXPIRED', 'انتهى وقت هذا السؤال.');
      return;
    }
    if (player.finished) {
      this.sendError(socket, 'MATCH_FINISHED', 'أكملت جميع أسئلة هذه المباراة.');
      return;
    }
    const expected = match.questions[player.questionIndex];
    if (!expected) {
      player.finished = true;
      this.sendError(socket, 'MATCH_FINISHED', 'أكملت جميع أسئلة هذه المباراة.');
      return;
    }
    if (questionKey !== expected.key) {
      this.sendError(socket, 'OUT_OF_ORDER', 'أجب عن السؤال الحالي أولًا.');
      return;
    }
    const question = expected;
    if (player.answeredKeys.has(questionKey)) {
      this.sendError(socket, 'ALREADY_ANSWERED', 'تمت الإجابة عن هذا السؤال بالفعل.');
      return;
    }
    const answer = rawAnswer.trim().slice(0, 80);
    if (!answer) {
      this.sendError(socket, 'EMPTY_ANSWER', 'اكتب إجابتك أولًا.');
      return;
    }

    const now = Date.now();
    player.totalTimeMs += Math.max(0, now - player.questionStartedAt);

    const correct = answersMatch(question.answer, answer);
    const result: AnsweredMatchQuestion = {
      key: question.key,
      answer,
      correct,
      correctAnswer: question.answer,
      explanation: question.explanation,
      pointsEarned: correct ? question.points : 0,
    };
    player.answers.push(result);
    player.answeredKeys.add(question.key);
    player.answeredCount = player.answers.length;
    player.score += result.pointsEarned;
    if (correct) player.correctCount += 1;
    recordMatchAnswer(
      this.db,
      match.id,
      userId,
      JSON.stringify(player.answers),
      player.score,
      player.correctCount,
      player.answeredCount,
      player.totalTimeMs,
    );

    this.send(socket, {
      type: 'match:answer',
      matchId,
      result,
      score: player.score,
      answeredCount: player.answeredCount,
      total: match.questions.length,
      finished: player.finished,
      waitingForOpponent: ![...match.players.values()].every((candidate) => candidate.answeredKeys.has(question.key)),
      nextIndex: player.questionIndex,
      nextDeadline: player.finished ? null : player.questionDeadline,
      serverNow: now,
    });
    this.broadcastProgress(match);
    this.tryAdvanceQuestion(match, now);
  }

  private startQuestionTimer(match: RuntimeMatch): void {
    this.clearQuestionTimer(match);
    if (match.finished) return;
    const delay = Math.max(0, match.questionDeadline - Date.now());
    match.questionTimer = setTimeout(() => {
      match.questionTimer = null;
      this.handleQuestionTimeout(match);
    }, delay);
  }

  private clearQuestionTimer(match: RuntimeMatch): void {
    if (match.questionTimer) {
      clearTimeout(match.questionTimer);
      match.questionTimer = null;
    }
  }

  private tryAdvanceQuestion(match: RuntimeMatch, now: number): void {
    const players = [...match.players.values()];
    if (!players.every((p) => p.finished || p.answeredKeys.has(match.questions[match.questionIndex]?.key))) return;
    if (players.every((p) => p.finished)) { this.finish(match, 'score'); return; }
    match.questionIndex += 1;
    if (match.questionIndex >= match.questions.length) {
      for (const p of players) p.finished = true;
      this.finish(match, 'score');
      return;
    }
    match.questionStartedAt = now;
    match.questionDeadline = now + match.questionMs;
    for (const p of players) {
      p.questionIndex = match.questionIndex;
      p.questionStartedAt = now;
      p.questionDeadline = match.questionDeadline;
    }
    this.startQuestionTimer(match);
    this.broadcast(match, { type: 'match:question-timeout', matchId: match.id, nextIndex: match.questionIndex, nextDeadline: match.questionDeadline, finished: false, serverNow: now });
  }

  private handleQuestionTimeout(match: RuntimeMatch): void {
    if (match.finished) return;
    const now = Date.now();
    if (match.pausedAt !== null || now < match.questionDeadline) return;
    for (const player of match.players.values()) {
      if (player.finished || player.answeredKeys.has(match.questions[match.questionIndex]?.key)) continue;
      player.totalTimeMs += Math.max(0, match.questionDeadline - player.questionStartedAt);
      player.questionIndex = match.questionIndex;
      player.answeredKeys.add(match.questions[match.questionIndex]!.key);
      recordMatchAnswer(this.db, match.id, player.userId, JSON.stringify(player.answers), player.score, player.correctCount, player.answeredCount, player.totalTimeMs);
    }
    this.broadcastProgress(match);
    this.tryAdvanceQuestion(match, match.questionDeadline);
  }

  private leaveMatch(userId: string, matchId: string): void {
    const match = this.matches.get(matchId);
    if (!match || match.finished) return;
    const player = match.players.get(userId);
    if (!player) return;
    const opponent = [...match.players.values()].find((candidate) => candidate.userId !== userId);
    if (!opponent) return;
    if (opponent.connected) {
      this.finish(match, 'forfeit', opponent.userId, userId);
    } else {
      this.finish(match, 'abandoned');
    }
  }

  private handleGraceExpired(match: RuntimeMatch, userId: string): void {
    if (match.finished) return;
    const player = match.players.get(userId);
    if (!player || player.connected) return;
    const opponent = [...match.players.values()].find((candidate) => candidate.userId !== userId);
    if (opponent?.connected) {
      this.finish(match, 'forfeit', opponent.userId, userId);
    } else {
      this.finish(match, 'abandoned');
    }
  }

  private finish(
    match: RuntimeMatch,
    reason: MatchEndReason,
    winnerId?: string,
    loserId?: string,
  ): void {
    if (match.finished) return;
    match.finished = true;
    if (match.timer) {
      clearTimeout(match.timer);
      match.timer = null;
    }
    this.clearQuestionTimer(match);
    for (const timer of match.graceTimers.values()) clearTimeout(timer);
    match.graceTimers.clear();

    const players = [...match.players.values()];
    if (players.length !== 2) {
      for (const player of players) this.activeByUser.delete(player.userId);
      this.matches.delete(match.id);
      abandonMatch(this.db, match.id);
      return;
    }

    let outcomeFor = new Map<string, MatchOutcome>();
    let finalReason: MatchEndReason = reason;
    let resolvedWinner = winnerId ?? null;
    let resolvedLoser = loserId ?? null;

    if (reason === 'abandoned') {
      for (const player of players) outcomeFor.set(player.userId, 'abandoned');
      resolvedWinner = null;
      resolvedLoser = null;
    } else if (reason === 'forfeit' && resolvedWinner && resolvedLoser) {
      outcomeFor.set(resolvedWinner, 'win');
      outcomeFor.set(resolvedLoser, 'loss');
    } else {
      const [first, second] = players as [RuntimePlayer, RuntimePlayer];
      if (first.score !== second.score) {
        resolvedWinner = first.score > second.score ? first.userId : second.userId;
      } else if (first.totalTimeMs !== second.totalTimeMs) {
        resolvedWinner = first.totalTimeMs < second.totalTimeMs ? first.userId : second.userId;
        if (reason === 'score') finalReason = 'time';
      } else {
        resolvedWinner = null;
      }
      if (resolvedWinner) {
        resolvedLoser = resolvedWinner === first.userId ? second.userId : first.userId;
        outcomeFor.set(resolvedWinner, 'win');
        outcomeFor.set(resolvedLoser, 'loss');
      } else {
        for (const player of players) outcomeFor.set(player.userId, 'draw');
      }
    }

    const rewardsFor = new Map<string, { points: number; xp: number }>();
    for (const player of players) {
      const outcome = outcomeFor.get(player.userId) ?? 'abandoned';
      if (outcome === 'abandoned') {
        rewardsFor.set(player.userId, { points: 0, xp: 0 });
        continue;
      }
      const eligible = countMatchRewardsToday(this.db, player.userId) < MATCH_REWARD_LIMIT_PER_DAY;
      const reward = MATCH_REWARDS[outcome];
      rewardsFor.set(player.userId, eligible ? reward : { points: 0, xp: 0 });
    }

    const finalized = finalizeMatch(this.db, {
      matchId: match.id,
      reason: finalReason,
      winnerId: resolvedWinner,
      loserId: resolvedLoser,
      players: players.map((player) => {
        const outcome = outcomeFor.get(player.userId) ?? 'abandoned';
        const reward = rewardsFor.get(player.userId) ?? { points: 0, xp: 0 };
        return {
          userId: player.userId,
          score: player.score,
          correctCount: player.correctCount,
          answeredCount: player.answeredCount,
          totalTimeMs: player.totalTimeMs,
          outcome,
          pointsAwarded: reward.points,
          xpAwarded: reward.xp,
        };
      }),
    });

    for (const player of players) {
      this.activeByUser.delete(player.userId);
    }
    this.matches.delete(match.id);

    if (!finalized) return;
    // Timer-driven finishes may have no connected recipients.
    void this.flush?.().catch(() => {});

    for (const player of players) {
      const updated = findUserById(this.db, player.userId);
      if (!updated) continue;
      const opponent = players.find((candidate) => candidate.userId !== player.userId);
      if (!opponent) continue;
      const reward = rewardsFor.get(player.userId) ?? { points: 0, xp: 0 };
      const end: MatchEnd = {
        matchId: match.id,
        outcome: outcomeFor.get(player.userId) ?? 'abandoned',
        reason: finalReason,
        you: this.resultView(player),
        opponent: this.resultView(opponent),
        pointsAwarded: reward.points,
        xpAwarded: reward.xp,
        rewardCapReached: countMatchRewardsToday(this.db, player.userId) >= MATCH_REWARD_LIMIT_PER_DAY,
        user: serializeUser(updated),
      };
      const socket = this.sockets.get(player.userId);
      if (socket) this.send(socket, { type: 'match:end', matchId: match.id, end });
    }
  }

  private setupView(match: RuntimeMatch, userId: string): MatchSetup {
    const player = match.players.get(userId);
    const opponent = [...match.players.values()].find((candidate) => candidate.userId !== userId);
    if (!player || !opponent) throw new Error('Invalid match runtime');
    return {
      matchId: match.id,
      startedAt: match.startedAtIso,
      durationMs: match.durationMs,
      questionMs: match.questionMs,
      questionDeadline: match.questionDeadline,
      serverNow: Date.now(),
      opponent: this.opponentView(opponent.summary),
      questions: match.questions.map(publicQuestion),
    };
  }

  private stateView(match: RuntimeMatch, player: RuntimePlayer): MatchState {
    const opponent = [...match.players.values()].find((candidate) => candidate.userId !== player.userId);
    if (!opponent) throw new Error('Invalid match runtime');
    return {
      ...this.setupView(match, player.userId),
      you: this.playerState(player),
      opponentState: this.playerState(opponent),
      myAnswers: player.answers,
      remainingMs: Math.max(0, match.matchDeadline - (match.pausedAt ?? Date.now())),
      questionIndex: player.questionIndex,
      questionDeadline: player.questionDeadline,
    };
  }

  private opponentView(summary: PlayerSummary): MatchOpponent {
    return {
      id: summary.id,
      username: summary.username,
      avatar: summary.avatar,
      title: summary.title,
      level: summary.level,
      points: summary.points,
    };
  }

  private playerState(player: RuntimePlayer): MatchPlayerState {
    return {
      userId: player.userId,
      username: player.summary.username,
      avatar: player.summary.avatar,
      title: player.summary.title,
      level: player.summary.level,
      score: player.score,
      correctCount: player.correctCount,
      answeredCount: player.answeredCount,
      finished: player.finished,
      connected: player.connected,
    };
  }

  private resultView(player: RuntimePlayer): MatchPlayerResult {
    return {
      userId: player.userId,
      username: player.summary.username,
      avatar: player.summary.avatar,
      title: player.summary.title,
      level: player.summary.level,
      score: player.score,
      correctCount: player.correctCount,
      answeredCount: player.answeredCount,
      totalTimeMs: player.totalTimeMs,
    };
  }

  private broadcastProgress(match: RuntimeMatch): void {
    const players = [...match.players.values()].map((player) => this.playerState(player));
    const remainingMs = Math.max(0, match.matchDeadline - (match.pausedAt ?? Date.now()));
    this.broadcast(match, { type: 'match:progress', matchId: match.id, players, remainingMs, serverNow: Date.now() });
  }

  private broadcastQueue(): void {
    this.queue.forEach((userId, index) => {
      const socket = this.sockets.get(userId);
      if (socket) {
        this.send(socket, { type: 'queue:update', position: index + 1, size: this.queue.length });
      }
    });
  }

  private broadcast(match: RuntimeMatch, message: ServerMessage): void {
    for (const player of match.players.values()) {
      const socket = this.sockets.get(player.userId);
      if (socket) this.send(socket, message);
    }
  }

  private send(socket: ServerWebSocket<WsData> | undefined, message: ServerMessage): void {
    if (!socket) return;
    try {
      const data = JSON.stringify(message);
      if (this.flush) {
        void this.flush().then(() => socket.send(data)).catch(() => socket.close(1011));
      } else socket.send(data);
    } catch {
      // Socket closed between the lookup and the send; disconnect handling will clean up.
    }
  }

  private sendError(
    socket: ServerWebSocket<WsData> | undefined,
    code: string,
    message: string,
  ): void {
    this.send(socket, { type: 'error', code, message });
  }

  /** Friends who are currently connected; used by the friends screen for live presence. */
  onlineFriends(userId: string): string[] {
    return listFriendIds(this.db, userId).filter((id) => this.sockets.has(id));
  }

  /** Exposed for diagnostics/tests: number of queued players. */
  queueSize(): number {
    return this.queue.length;
  }

  /** Exposed for diagnostics/tests: whether a user is in an active match. */
  activeMatchId(userId: string): string | null {
    return this.activeByUser.get(userId) ?? null;
  }
}
