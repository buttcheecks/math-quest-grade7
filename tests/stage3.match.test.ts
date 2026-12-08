import type { ServerWebSocket } from 'bun';
import { afterEach, describe, expect, test } from 'bun:test';
import { rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { MatchHub } from '../src/server/match/hub';
import { openDatabase } from '../src/server/db';
import { matchHistory } from '../src/server/repositories/matches';
import { leaderboard, respondToFriendRequest, sendFriendRequest } from '../src/server/repositories/social';
import { createUser } from '../src/server/repositories/users';
import type { WsData } from '../src/server/context';
import { MATCH_REWARD_LIMIT_PER_DAY } from '../src/shared/social';
import type { ServerMessage } from '../src/shared/social';

class TestSocket {
  readonly messages: ServerMessage[] = [];
  closed = false;

  constructor(readonly data: WsData) {}

  send(raw: string): void {
    this.messages.push(JSON.parse(raw) as ServerMessage);
  }

  close(): void {
    this.closed = true;
  }
}

function socket(userId: string): TestSocket {
  return new TestSocket({ userId, sessionId: `session-${userId}` });
}

function connect(hub: MatchHub, ws: TestSocket): void {
  hub.connect(ws as unknown as ServerWebSocket<WsData>);
}

function disconnect(hub: MatchHub, ws: TestSocket): void {
  hub.disconnect(ws as unknown as ServerWebSocket<WsData>);
}

async function waitForMessage(
  ws: TestSocket,
  predicate: (message: ServerMessage) => boolean,
  timeoutMs = 1_500,
): Promise<ServerMessage> {
  const endAt = Date.now() + timeoutMs;
  while (Date.now() < endAt) {
    const found = ws.messages.find(predicate);
    if (found) return found;
    await new Promise((resolve) => setTimeout(resolve, 5));
  }
  throw new Error('Timed out waiting for expected match message');
}

async function createFixture(options: { questionMs?: number; durationMs?: number; graceMs?: number } = {}) {
  const dbPath = join(tmpdir(), `mathquest-stage3-${process.pid}-${crypto.randomUUID()}.db`);
  const db = openDatabase(dbPath);
  const first = createUser(db, 'TimerLearnerA', 'not-a-real-password-hash');
  const second = createUser(db, 'TimerLearnerB', 'not-a-real-password-hash');
  const hub = new MatchHub({
    db,
    questionMs: options.questionMs ?? 1_000,
    durationMs: options.durationMs ?? 5_000,
    graceMs: options.graceMs ?? 500,
  });
  const firstSocket = socket(first.id);
  const secondSocket = socket(second.id);
  connect(hub, firstSocket);
  connect(hub, secondSocket);
  hub.handleMessage(firstSocket as unknown as ServerWebSocket<WsData>, JSON.stringify({ type: 'queue:join' }));
  hub.handleMessage(secondSocket as unknown as ServerWebSocket<WsData>, JSON.stringify({ type: 'queue:join' }));

  const found = firstSocket.messages.find((message) => message.type === 'match:found');
  if (!found || found.type !== 'match:found') throw new Error('Test players were not matched');

  return {
    db,
    dbPath,
    hub,
    first,
    second,
    firstSocket,
    secondSocket,
    match: found.match,
    async close() {
      hub.close();
      db.close();
      for (const suffix of ['', '-wal', '-shm']) rmSync(`${dbPath}${suffix}`, { force: true });
    },
  };
}

describe('multiplayer deadlines, reconnects, and cleanup', () => {
  const fixtures: Array<Awaited<ReturnType<typeof createFixture>>> = [];

  afterEach(async () => {
    while (fixtures.length) await fixtures.pop()?.close();
  });

  test('question deadlines time out unanswered players and advance the shared question', async () => {
    const fixture = await createFixture({ questionMs: 90, durationMs: 1_500 });
    fixtures.push(fixture);
    const timeout = await waitForMessage(
      fixture.firstSocket,
      (message) => message.type === 'match:question-timeout' && message.nextIndex === 1,
    );
    expect(timeout.type).toBe('match:question-timeout');
    const players = fixture.db
      .query('SELECT answered_count, score FROM match_players WHERE match_id = ? ORDER BY user_id')
      .all(fixture.match.matchId) as Array<{ answered_count: number; score: number }>;
    expect(players).toHaveLength(2);
    expect(players.every((player) => player.answered_count === 0 && player.score === 0)).toBe(true);
  });

  test('keeps the shared question timer alive after only one player answers', async () => {
    const fixture = await createFixture({ questionMs: 220, durationMs: 1_500 });
    fixtures.push(fixture);
    fixture.hub.handleMessage(
      fixture.firstSocket as unknown as ServerWebSocket<WsData>,
      JSON.stringify({
        type: 'match:answer',
        matchId: fixture.match.matchId,
        questionKey: fixture.match.questions[0]!.key,
        answer: 'not-the-answer',
      }),
    );
    expect(fixture.firstSocket.messages.some((message) => message.type === 'match:answer')).toBe(true);

    const timeout = await waitForMessage(
      fixture.firstSocket,
      (message) => message.type === 'match:question-timeout' && message.nextIndex === 1,
    );
    expect(timeout.type).toBe('match:question-timeout');
    expect(fixture.secondSocket.messages.some(
      (message) => message.type === 'match:question-timeout' && message.nextIndex === 1,
    )).toBe(true);

    const first = fixture.db
      .query('SELECT answered_count FROM match_players WHERE match_id = ? AND user_id = ?')
      .get(fixture.match.matchId, fixture.first.id) as { answered_count: number };
    const second = fixture.db
      .query('SELECT answered_count FROM match_players WHERE match_id = ? AND user_id = ?')
      .get(fixture.match.matchId, fixture.second.id) as { answered_count: number };
    expect(first.answered_count).toBe(1);
    expect(second.answered_count).toBe(0);
  });

  test('a late answer for an expired question is rejected and earns no score', async () => {
    const fixture = await createFixture({ questionMs: 80, durationMs: 1_500 });
    fixtures.push(fixture);
    await waitForMessage(
      fixture.firstSocket,
      (message) => message.type === 'match:question-timeout' && message.nextIndex === 1,
    );

    fixture.hub.handleMessage(
      fixture.firstSocket as unknown as ServerWebSocket<WsData>,
      JSON.stringify({
        type: 'match:answer',
        matchId: fixture.match.matchId,
        questionKey: fixture.match.questions[0]!.key,
        answer: '999999',
      }),
    );

    expect(fixture.firstSocket.messages.some((message) => message.type === 'error' && message.code === 'OUT_OF_ORDER')).toBe(true);
    const player = fixture.db
      .query('SELECT answered_count, score FROM match_players WHERE match_id = ? AND user_id = ?')
      .get(fixture.match.matchId, fixture.first.id) as { answered_count: number; score: number };
    expect(player).toEqual({ answered_count: 0, score: 0 });
  });

  test('reconnecting within the grace period restores state and pauses the question clock', async () => {
    const fixture = await createFixture({ questionMs: 1_200, durationMs: 5_000, graceMs: 500 });
    fixtures.push(fixture);
    const initialDeadline = fixture.match.questionDeadline;
    disconnect(fixture.hub, fixture.firstSocket);
    await new Promise((resolve) => setTimeout(resolve, 70));

    const replacement = socket(fixture.first.id);
    connect(fixture.hub, replacement);
    const restored = await waitForMessage(replacement, (message) => message.type === 'match:state');
    expect(restored.type).toBe('match:state');
    if (restored.type === 'match:state') {
      expect(restored.match.questionDeadline).toBeGreaterThanOrEqual(initialDeadline + 50);
      expect(restored.match.questionIndex).toBe(0);
    }
    expect(fixture.secondSocket.messages.some((message) => message.type === 'match:opponent-back')).toBe(true);
  });

  test('grace expiry finalizes the match and clears both active-player entries', async () => {
    const fixture = await createFixture({ questionMs: 2_000, durationMs: 6_000, graceMs: 60 });
    fixtures.push(fixture);
    disconnect(fixture.hub, fixture.firstSocket);
    const end = await waitForMessage(fixture.secondSocket, (message) => message.type === 'match:end');
    expect(end.type).toBe('match:end');
    if (end.type === 'match:end') {
      expect(end.end.outcome).toBe('win');
      expect(end.end.reason).toBe('forfeit');
    }
    expect(fixture.hub.activeMatchId(fixture.first.id)).toBeNull();
    expect(fixture.hub.activeMatchId(fixture.second.id)).toBeNull();
    expect(fixture.db.query('SELECT status FROM matches WHERE id = ?').get(fixture.match.matchId)).toEqual({ status: 'completed' });
  });

  test('closing the hub abandons active matches and clears timers and runtime state', async () => {
    const fixture = await createFixture({ questionMs: 2_000, durationMs: 6_000, graceMs: 2_000 });
    fixtures.push(fixture);
    fixture.hub.close();
    expect(fixture.hub.activeMatchId(fixture.first.id)).toBeNull();
    expect(fixture.hub.activeMatchId(fixture.second.id)).toBeNull();
    expect(fixture.hub.queueSize()).toBe(0);
    expect(fixture.db.query('SELECT status FROM matches WHERE id = ?').get(fixture.match.matchId)).toEqual({ status: 'abandoned' });
  });

  test('accepted friends are reflected in social scope and live presence', async () => {
    const fixture = await createFixture({ questionMs: 2_000, durationMs: 6_000 });
    fixtures.push(fixture);
    const request = sendFriendRequest(fixture.db, fixture.first.id, fixture.second.username);
    expect(request.status).toBe('pending');
    respondToFriendRequest(fixture.db, fixture.second.id, request.friendshipId, true);

    expect(fixture.hub.onlineFriends(fixture.first.id)).toEqual([fixture.second.id]);
    const friendsBoard = leaderboard(fixture.db, fixture.first.id, 'friends', 50);
    expect(friendsBoard.rows.map((entry) => entry.summary.id).sort()).toEqual([fixture.first.id, fixture.second.id].sort());
    expect(friendsBoard.totalPlayers).toBe(2);

    disconnect(fixture.hub, fixture.secondSocket);
    expect(fixture.hub.onlineFriends(fixture.first.id)).toEqual([]);
  });

  test('match rewards immediately update global and friends leaderboard data', async () => {
    const fixture = await createFixture({ questionMs: 2_000, durationMs: 6_000 });
    fixtures.push(fixture);
    const request = sendFriendRequest(fixture.db, fixture.first.id, fixture.second.username);
    respondToFriendRequest(fixture.db, fixture.second.id, request.friendshipId, true);

    fixture.hub.handleMessage(
      fixture.firstSocket as unknown as ServerWebSocket<WsData>,
      JSON.stringify({ type: 'match:leave', matchId: fixture.match.matchId }),
    );
    await waitForMessage(fixture.secondSocket, (message) => message.type === 'match:end');

    const global = leaderboard(fixture.db, fixture.first.id, 'global', 50);
    const friends = leaderboard(fixture.db, fixture.first.id, 'friends', 50);
    expect(global.rows[0]?.summary.id).toBe(fixture.second.id);
    expect(global.me?.rank).toBe(2);
    expect(friends.rows[0]?.summary.id).toBe(fixture.second.id);
    expect(friends.me?.rank).toBe(2);
  });

  test('daily reward cap suppresses further points and XP for an ineligible player', async () => {
    const fixture = await createFixture({ questionMs: 2_000, durationMs: 6_000 });
    fixtures.push(fixture);
    const createdAt = new Date().toISOString();
    const insertEvent = fixture.db.query(
      `INSERT INTO point_events (id, user_id, amount, xp_amount, reason, ref_id, idempotency_key, created_at)
       VALUES (?, ?, 1, 1, 'match_loss', ?, ?, ?)`,
    );
    for (let index = 0; index < MATCH_REWARD_LIMIT_PER_DAY; index += 1) {
      insertEvent.run(crypto.randomUUID(), fixture.first.id, `prior-match-${index}`, `prior:${index}`, createdAt);
    }

    fixture.hub.handleMessage(
      fixture.firstSocket as unknown as ServerWebSocket<WsData>,
      JSON.stringify({ type: 'match:leave', matchId: fixture.match.matchId }),
    );
    const end = await waitForMessage(fixture.firstSocket, (message) => message.type === 'match:end');
    expect(end.type).toBe('match:end');
    if (end.type === 'match:end') {
      expect(end.end.outcome).toBe('loss');
      expect(end.end.pointsAwarded).toBe(0);
      expect(end.end.xpAwarded).toBe(0);
      expect(end.end.rewardCapReached).toBe(true);
    }
    const user = fixture.db.query('SELECT points, xp FROM users WHERE id = ?').get(fixture.first.id);
    expect(user).toEqual({ points: 0, xp: 0 });
  });

  test('a match abandoned after both disconnects remains visible in match history without rewards', async () => {
    const fixture = await createFixture({ questionMs: 2_000, durationMs: 6_000, graceMs: 60 });
    fixtures.push(fixture);
    disconnect(fixture.hub, fixture.firstSocket);
    disconnect(fixture.hub, fixture.secondSocket);
    await new Promise((resolve) => setTimeout(resolve, 90));
    const history = matchHistory(fixture.db, fixture.first.id);
    expect(history).toHaveLength(1);
    expect(history[0]?.outcome).toBe('abandoned');
    expect(history[0]?.pointsAwarded).toBe(0);
    expect(history[0]?.xpAwarded).toBe(0);
    expect(fixture.db.query('SELECT status, end_reason FROM matches WHERE id = ?').get(fixture.match.matchId))
      .toEqual({ status: 'completed', end_reason: 'abandoned' });
  });
});
