import {
  LEVEL_SEQUENCE,
  MAX_STARS,
  TOTAL_LEVELS,
  WORLDS,
  type WorldsResponse,
  starsFor,
} from '../shared/game';

const STORAGE_KEY = 'math-quest-local-progress-v1';

export interface LocalLevelProgress {
  stars: number;
  bestScore: number;
  bestAccuracy: number;
  attempts: number;
}

export interface LocalProgress {
  points: number;
  levels: Record<string, LocalLevelProgress>;
}

const EMPTY: LocalProgress = { points: 0, levels: {} };

export function readLocalProgress(): LocalProgress {
  try {
    const parsed = JSON.parse(localStorage.getItem(STORAGE_KEY) ?? 'null') as Partial<LocalProgress> | null;
    if (!parsed || typeof parsed !== 'object') return EMPTY;
    return {
      points: Number.isFinite(parsed.points) ? Math.max(0, Number(parsed.points)) : 0,
      levels: parsed.levels && typeof parsed.levels === 'object' ? parsed.levels : {},
    };
  } catch {
    return EMPTY;
  }
}

export function recordLocalResult(levelId: string, correct: number, total: number, points: number): LocalLevelProgress {
  const progress = readLocalProgress();
  const previous = progress.levels[levelId];
  const stars = starsFor(correct, total);
  const next: LocalLevelProgress = {
    stars: Math.max(previous?.stars ?? 0, stars),
    bestScore: Math.max(previous?.bestScore ?? 0, correct),
    bestAccuracy: Math.max(previous?.bestAccuracy ?? 0, total ? correct / total : 0),
    attempts: (previous?.attempts ?? 0) + 1,
  };
  progress.points += Math.max(0, points);
  progress.levels[levelId] = next;
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(progress));
    window.dispatchEvent(new Event('math-quest-local-progress'));
  } catch {
    // The game still shows this run's result if browser storage is unavailable.
  }
  return next;
}

export function buildLocalWorldsResponse(): WorldsResponse {
  const progress = readLocalProgress();
  let unlocked = true;
  let totalStars = 0;
  let clearedLevels = 0;
  let currentLevelId: string | null = null;
  const worlds: WorldsResponse['worlds'] = WORLDS.map((world) => {
    const levels = world.levels.map((level) => {
      const saved = progress.levels[level.id];
      const levelUnlocked = unlocked;
      if (saved?.stars) clearedLevels += 1;
      totalStars += saved?.stars ?? 0;
      if (levelUnlocked && !currentLevelId) currentLevelId = level.id;
      if (!saved?.stars) unlocked = false;
      return {
        ...level,
        unlocked: levelUnlocked,
        cleared: Boolean(saved?.stars),
        stars: saved?.stars ?? 0,
        bestScore: saved?.bestScore ?? 0,
        bestAccuracy: saved?.bestAccuracy ?? 0,
        attempts: saved?.attempts ?? 0,
      };
    });
    const worldUnlocked = levels.some((level) => level.unlocked);
    return {
      ...world,
      unlocked: worldUnlocked,
      cleared: levels.every((level) => level.cleared),
      stars: levels.reduce((sum, level) => sum + level.stars, 0),
      maxStars: world.levels.length * 3,
      levels,
    };
  });
  const firstIncomplete = LEVEL_SEQUENCE.find((level) => !progress.levels[level.id]?.stars);
  currentLevelId = firstIncomplete?.id ?? null;
  return {
    worlds,
    totalStars,
    maxStars: MAX_STARS,
    clearedLevels,
    totalLevels: TOTAL_LEVELS,
    currentLevelId,
  };
}
