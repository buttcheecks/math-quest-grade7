import { afterEach, beforeEach, describe, expect, test } from 'bun:test';
import { buildLocalWorldsResponse, readLocalProgress, recordLocalResult } from '../src/client/local-progress';

const originalStorage = Object.getOwnPropertyDescriptor(globalThis, 'localStorage');
let values: Map<string, string>;

beforeEach(() => {
  values = new Map();
  Object.defineProperty(globalThis, 'localStorage', {
    configurable: true,
    value: {
      getItem: (key: string) => values.get(key) ?? null,
      setItem: (key: string, value: string) => values.set(key, value),
    },
  });
});

afterEach(() => {
  if (originalStorage) Object.defineProperty(globalThis, 'localStorage', originalStorage);
  else Reflect.deleteProperty(globalThis, 'localStorage');
});

describe('device-local practice progress', () => {
  test('stores stars and points locally and unlocks the next level', () => {
    const before = buildLocalWorldsResponse();
    expect(before.worlds[0]?.levels[0]?.unlocked).toBe(true);
    expect(before.worlds[0]?.levels[1]?.unlocked).toBe(false);

    recordLocalResult('w1-l2', 5, 5, 50);
    const skipped = buildLocalWorldsResponse();
    expect(skipped.worlds[0]?.levels[1]?.unlocked).toBe(false);
    expect(skipped.worlds[0]?.levels[2]?.unlocked).toBe(false);

    recordLocalResult('w1-l1', 4, 5, 40);
    const after = buildLocalWorldsResponse();
    expect(readLocalProgress().points).toBe(90);
    expect(after.totalStars).toBe(5);
    expect(after.worlds[0]?.levels[0]?.cleared).toBe(true);
    expect(after.worlds[0]?.levels[1]?.unlocked).toBe(true);
    expect(after.worlds[0]?.levels[1]?.cleared).toBe(true);
    expect(after.worlds[0]?.levels[2]?.unlocked).toBe(true);
  });
});
