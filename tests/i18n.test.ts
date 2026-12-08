import { describe, expect, test } from 'bun:test';
import { readFileSync } from 'node:fs';
import { gameCopy, mathCopy } from '../src/client/i18n';
import { LEVEL_SEQUENCE, TOPIC_LABELS, WORLDS } from '../src/shared/game';
import { buildLevelQuestions } from '../src/server/game/questions';
import { localizeServerError } from '../src/client/api';

describe('language copy', () => {
  test('keeps Arabic source copy and translates common curriculum labels', () => {
    expect(gameCopy('العمليات والأولويات', 'ar')).toBe('العمليات والأولويات');
    expect(gameCopy('العمليات والأولويات', 'en')).toBe('Operations and order');
    expect(gameCopy('تحدي ختامي', 'en')).toBe('Unit Review');
  });

  test('translates every current world and level catalog label', () => {
    const catalogCopy = WORLDS.flatMap((world) => [
      world.name,
      world.summary,
      world.period,
      ...world.levels.flatMap((level) => [level.name, level.blurb]),
    ]).concat(Object.values(TOPIC_LABELS));
    expect(catalogCopy.filter((copy) => gameCopy(copy, 'en') === copy)).toEqual([]);
  });

  test('keeps RTL-only CSS overrides scoped so English LTR can flow naturally', () => {
    const css = readFileSync(new URL('../src/client/styles.css', import.meta.url), 'utf8');
    expect(css).not.toMatch(/html\s*\{\s*direction:\s*rtl/);
    expect(css).toContain("html[dir='rtl'] .input-action");
    expect(css).toContain("html[dir='rtl'] .auth-aside");
  });

  test('localizes server errors and validation field messages in English', () => {
    expect(localizeServerError('LEVEL_LOCKED', 'أكمل المستوى السابق أولًا لفتح هذا المستوى.', 'en'))
      .toBe('Complete the previous level to unlock this one.');
    expect(localizeServerError('RATE_LIMITED', 'محاولات كثيرة. انتظر 17 ثانية ثم حاول مجددًا.', 'en'))
      .toBe('Too many attempts. Wait 17 seconds and try again.');
    expect(localizeServerError('UPGRADE_FAILED', 'تعذّر بدء الاتصال المباشر.', 'en'))
      .toBe('Could not start the live connection. Please try again.');
    expect(localizeServerError('VALIDATION_FAILED', 'اسم المستخدم يجب ألا يقل عن 3 أحرف.', 'en'))
      .toBe('Username must be at least 3 characters.');
    expect(localizeServerError('LEVEL_LOCKED', 'أكمل المستوى السابق أولًا لفتح هذا المستوى.', 'ar'))
      .toBe('أكمل المستوى السابق أولًا لفتح هذا المستوى.');
  });

  test('does not corrupt dynamic text that has no translation entry', () => {
    expect(gameCopy('اسم مستخدم جديد', 'en')).toBe('اسم مستخدم جديد');
  });

  test('translates generated math wording without changing values or operators', () => {
    expect(mathCopy('احسب: 8 × 7', 'en')).toBe('Calculate: 8 × 7');
    expect(mathCopy('الطرح: 20 − 3 = 17.', 'en')).toBe('Subtraction: 20 − 3 = 17.');
    expect(mathCopy('احسب: 8 × 7', 'ar')).toBe('احسب: 8 × 7');
  });

  test('keeps coordinate variables as Latin x and y in Arabic questions', () => {
    const xPrompt = mathCopy('النقطة (3، 5)؛ ما إحداثي x؟', 'ar');
    const yPrompt = mathCopy('النقطة (3، 5)؛ ما إحداثي y؟', 'ar');
    expect(xPrompt).toContain('x');
    expect(yPrompt).toContain('y');
    expect(xPrompt).not.toContain('السيني');
    expect(yPrompt).not.toContain('الصادي');
    expect(mathCopy('انعكست النقطة (3، 5) حول محور x.', 'en')).toContain('x-axis');
    expect(mathCopy('انعكست النقطة (3، 5) حول محور y.', 'en')).toContain('y-axis');
  });

  test('English mode translates generated prompts and explanations across the catalog', () => {
    const representativeLevels = [...new Map(LEVEL_SEQUENCE.map((level) => [level.topic, level])).values()];
    const englishCopy: string[] = [];
    for (let seed = 0; seed < 100; seed += 1) {
      for (const [index, level] of representativeLevels.entries()) {
        for (const question of buildLevelQuestions(level, seed * 1000 + index)) {
          englishCopy.push(mathCopy(question.prompt, 'en'), mathCopy(question.explanation, 'en'));
        }
      }
    }
    expect(englishCopy.join('\n')).not.toMatch(/[\u0600-\u06ff]/);
  }, 15_000);
});
