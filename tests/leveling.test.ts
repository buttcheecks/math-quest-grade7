import { describe, expect, test } from 'bun:test';
import { MAX_LEVEL, progressionFromXp, xpForLevel } from '../src/shared/leveling';

describe('leveling curve', () => {
  test('starts at level 1 with a 100 XP bar', () => {
    const progress = progressionFromXp(0);
    expect(progress.level).toBe(1);
    expect(progress.xpIntoLevel).toBe(0);
    expect(progress.xpForNext).toBe(100);
    expect(progress.progress).toBe(0);
  });

  test('levels up exactly at the threshold', () => {
    expect(progressionFromXp(99).level).toBe(1);
    const levelTwo = progressionFromXp(100);
    expect(levelTwo.level).toBe(2);
    expect(levelTwo.xpIntoLevel).toBe(0);
    expect(levelTwo.xpForNext).toBe(xpForLevel(2));
    expect(levelTwo.xpForNext).toBe(160);
  });

  test('accumulates thresholds correctly', () => {
    expect(progressionFromXp(260).level).toBe(3);
    expect(progressionFromXp(260).xpIntoLevel).toBe(0);
    expect(progressionFromXp(300).level).toBe(3);
    expect(progressionFromXp(300).xpIntoLevel).toBe(40);
  });

  test('caps at the maximum level', () => {
    const progress = progressionFromXp(10_000_000);
    expect(progress.level).toBe(MAX_LEVEL);
    expect(progress.xpForNext).toBe(0);
    expect(progress.progress).toBe(1);
  });
});
