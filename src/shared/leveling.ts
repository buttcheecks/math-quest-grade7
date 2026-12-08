export const MAX_LEVEL = 99;

/** XP required to advance from `level` to `level + 1`. */
export function xpForLevel(level: number): number {
  if (level >= MAX_LEVEL) return 0;
  const safe = Math.max(1, Math.floor(level));
  return 100 + (safe - 1) * 60;
}

export interface Progression {
  level: number;
  xpIntoLevel: number;
  xpForNext: number;
  progress: number;
}

export function progressionFromXp(totalXp: number): Progression {
  let level = 1;
  let remaining = Math.max(0, Math.floor(totalXp));
  while (level < MAX_LEVEL) {
    const needed = xpForLevel(level);
    if (remaining < needed) break;
    remaining -= needed;
    level += 1;
  }
  const xpForNext = xpForLevel(level);
  return {
    level,
    xpIntoLevel: remaining,
    xpForNext,
    progress: xpForNext > 0 ? Math.min(1, remaining / xpForNext) : 1,
  };
}
