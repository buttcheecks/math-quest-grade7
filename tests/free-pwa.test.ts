import { describe, expect, test } from 'bun:test';
import { LEVEL_SEQUENCE, WORLDS } from '../src/shared/game';
import { buildLevelQuestions } from '../src/server/game/questions';
import { answersMatch } from '../src/server/game/answers';

describe('free static PWA', () => {
  test('generates valid five-question solo lessons for every curriculum level', () => {
    for (const [index, level] of LEVEL_SEQUENCE.entries()) {
      const questions = buildLevelQuestions(level, 50_000 + index);
      expect(questions).toHaveLength(5);
      expect(questions.every((question) => question.answer.length > 0 && question.prompt.length > 0)).toBe(true);
      for (const question of questions) {
        expect(answersMatch(question.answer, question.answer)).toBe(true);
      }
    }
    expect(WORLDS).toHaveLength(8);
    expect(LEVEL_SEQUENCE).toHaveLength(48);
  });

  test('static app saves locally and does not call a server API', async () => {
    const app = await Bun.file('src/free/main.tsx').text();
    const worker = await Bun.file('src/free/sw.js').text();
    const manifest = JSON.parse(await Bun.file('src/free/manifest.webmanifest').text()) as {
      start_url: string;
      scope: string;
      display: string;
    };
    expect(app).toContain('math-quest-free-progress-v1');
    expect(app).toContain('localStorage');
    expect(app).not.toMatch(/fetch\s*\(\s*['"`]\/api\//);
    expect(manifest.start_url).toBe('./');
    expect(manifest.scope).toBe('./');
    expect(manifest.display).toBe('standalone');
    expect(worker).toContain('addAll(CORE)');
    expect(worker).not.toContain('/api/');
  });
});
