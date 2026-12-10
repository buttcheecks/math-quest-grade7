import { describe, expect, test } from 'bun:test';
import { isolateMath } from '../src/client/bidi';

const LRI = '\u2066';
const PDI = '\u2069';

describe('RTL math isolation', () => {
  test('wraps division so 36 ÷ 6 cannot render as 6 ÷ 36', () => {
    expect(isolateMath('احسب: 36 ÷ 6')).toBe(`احسب: ${LRI}36 ÷ 6${PDI}`);
  });

  test('keeps subtraction order and multi-term expressions intact', () => {
    expect(isolateMath('احسب: 36 − 6')).toBe(`احسب: ${LRI}36 − 6${PDI}`);
    expect(isolateMath('احسب: 8 + 3 × 12 − 5')).toBe(`احسب: ${LRI}8 + 3 × 12 − 5${PDI}`);
    expect(isolateMath('احسب: (2 + 3) × 4')).toBe(`احسب: ${LRI}(2 + 3) × 4${PDI}`);
  });

  test('isolates fractions, ratios, signs and equations', () => {
    expect(isolateMath('ما قيمة 3/4 من 20؟')).toBe(`ما قيمة ${LRI}3/4${PDI} من 20؟`);
    expect(isolateMath('بسّط النسبة 6:9')).toBe(`بسّط النسبة ${LRI}6:9${PDI}`);
    expect(isolateMath('الناتج −7')).toBe(`الناتج ${LRI}−7${PDI}`);
    expect(isolateMath('حل المعادلة: 4x = 20')).toBe(`حل المعادلة: ${LRI}4x = 20${PDI}`);
  });

  test('keeps comparison signs in LTR order inside RTL prompts and choices', () => {
    expect(isolateMath('قارن: −8 ○ −2')).toBe(`قارن: ${LRI}−8 ○ −2${PDI}`);
    expect(isolateMath('−8 < −2')).toBe(`${LRI}−8 < −2${PDI}`);
    expect(isolateMath('<')).toBe(`${LRI}<${PDI}`);
    expect(isolateMath('>')).toBe(`${LRI}>${PDI}`);
  });

  test('keeps x first and y second in ordered coordinate pairs inside RTL text', () => {
    expect(isolateMath('النقطة (3، 5)')).toBe(`النقطة ${LRI}(3، 5)${PDI}`);
    expect(isolateMath('النقطة (−3، 5)')).toBe(`النقطة ${LRI}(−3، 5)${PDI}`);
  });

  test('isolates each expression separately and leaves plain prose alone', () => {
    expect(isolateMath('نضرب 3 × 4 = 12 ثم نجمع 12 + 1 = 13')).toBe(
      `نضرب ${LRI}3 × 4 = 12${PDI} ثم نجمع ${LRI}12 + 1 = 13${PDI}`,
    );
    expect(isolateMath('قيمة 25% من 80')).toBe('قيمة 25% من 80');
    expect(isolateMath('أهلًا بعودتك')).toBe('أهلًا بعودتك');
    expect(isolateMath('')).toBe('');
  });
});
