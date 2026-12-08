import type { Difficulty, LevelDef, QuestionKind, TopicId } from '../../shared/game';
import { formatFraction, gcd, lcm } from './answers';
import { createRng, type Rng } from './random';

export interface GeneratedQuestion {
  key: string;
  index: number;
  total: number;
  prompt: string;
  kind: QuestionKind;
  options: string[] | null;
  answer: string;
  explanation: string;
  points: number;
  topic: TopicId;
  difficulty: Difficulty;
}

interface QuestionCore {
  prompt: string;
  kind: QuestionKind;
  options: string[] | null;
  answer: string;
  explanation: string;
}

interface Template {
  id: string;
  topic: TopicId;
  build: (rng: Rng, difficulty: Difficulty) => QuestionCore;
}

export const POINTS_BY_DIFFICULTY: Record<Difficulty, number> = {
  easy: 10,
  medium: 15,
  hard: 20,
};

function tier(difficulty: Difficulty): number {
  return difficulty === 'easy' ? 0 : difficulty === 'medium' ? 1 : 2;
}

function minus(value: number): string {
  return value < 0 ? `−${Math.abs(value)}` : String(value);
}

function decimal(value: number): string {
  return String(Number(value.toFixed(2)));
}

function inputQ(prompt: string, answer: string | number, explanation: string): QuestionCore {
  return { prompt, kind: 'input', options: null, answer: String(answer), explanation };
}

function uniqueOptions(correct: string, options: readonly string[]): string[] {
  const all = [correct, ...options];
  const seen = new Set<string>();
  const result: string[] = [];
  for (const option of all) {
    if (!seen.has(option)) {
      seen.add(option);
      result.push(option);
    }
  }
  if (result.length < 2) throw new Error('Choice questions need at least two distinct options');
  return result;
}

function choiceQ(
  rng: Rng,
  prompt: string,
  correct: string,
  options: readonly string[],
  explanation: string,
): QuestionCore {
  return {
    prompt,
    kind: 'choice',
    options: rng.shuffle(uniqueOptions(correct, options)),
    answer: correct,
    explanation,
  };
}

function fractionPrompt(numerator: number, denominator: number): string {
  return `${numerator}/${denominator}`;
}

/* ------------------------------------------------------------------ */
/* Integers and order of operations                                    */
/* ------------------------------------------------------------------ */

const integerTemplates: Template[] = [
  {
    id: 'int-add-sub',
    topic: 'integers',
    build(rng, difficulty) {
      const t = tier(difficulty);
      const a = rng.int(18, 70);
      const b = rng.int(6, 35);
      const c = rng.int(3, 24);
      if (t === 0) {
        return inputQ(`احسب: ${a} − ${b}`, a - b, `الطرح: ${a} − ${b} = ${a - b}.`);
      }
      if (t === 1) {
        return inputQ(
          `احسب: ${a} − ${b} + ${c}`,
          a - b + c,
          `ننفّذ من اليسار إلى اليمين: ${a} − ${b} = ${a - b}، ثم ${a - b} + ${c} = ${a - b + c}.`,
        );
      }
      const d = rng.int(4, 18);
      return inputQ(
        `احسب: ${a} − ${b} − ${c} + ${d}`,
        a - b - c + d,
        `خطوة بخطوة: ${a} − ${b} = ${a - b}، ثم − ${c} = ${a - b - c}، وأخيرًا + ${d} = ${a - b - c + d}.`,
      );
    },
  },
  {
    id: 'int-multiply',
    topic: 'integers',
    build(rng, difficulty) {
      const t = tier(difficulty);
      const a = rng.int(3, t === 0 ? 9 : 14);
      const b = rng.int(3, t === 0 ? 9 : 13);
      if (t === 0) {
        return inputQ(`احسب: ${a} × ${b}`, a * b, `جدول الضرب: ${a} × ${b} = ${a * b}.`);
      }
      if (t === 1) {
        const c = rng.int(7, 40);
        return inputQ(
          `احسب: ${a} × ${b} + ${c}`,
          a * b + c,
          `الضرب أولًا: ${a} × ${b} = ${a * b}، ثم ${a * b} + ${c} = ${a * b + c}.`,
        );
      }
      const c = rng.int(2, 9);
      return inputQ(
        `احسب: ${a} × ${b} − ${c} × ${c}`,
        a * b - c * c,
        `نحسب الضربين: ${a} × ${b} = ${a * b} و${c} × ${c} = ${c * c}، ثم ${a * b} − ${c * c} = ${a * b - c * c}.`,
      );
    },
  },
  {
    id: 'int-divide',
    topic: 'integers',
    build(rng, difficulty) {
      const t = tier(difficulty);
      const divisor = rng.int(2, t === 0 ? 6 : 12);
      const quotient = rng.int(3, t === 0 ? 9 : 15);
      const dividend = divisor * quotient;
      if (t === 0) {
        return inputQ(
          `احسب: ${dividend} ÷ ${divisor}`,
          quotient,
          `${divisor} × ${quotient} = ${dividend}، إذن ${dividend} ÷ ${divisor} = ${quotient}.`,
        );
      }
      const c = rng.int(5, 30);
      return inputQ(
        `احسب: ${dividend} ÷ ${divisor} + ${c}`,
        quotient + c,
        `القسمة أولًا: ${dividend} ÷ ${divisor} = ${quotient}، ثم ${quotient} + ${c} = ${quotient + c}.`,
      );
    },
  },
  {
    id: 'int-priority',
    topic: 'integers',
    build(rng, difficulty) {
      const t = tier(difficulty);
      const a = rng.int(8, 40);
      const b = rng.int(2, 9);
      const c = rng.int(6, 45);
      if (t === 0) {
        return inputQ(
          `احسب: ${a} + ${b} × ${c}`,
          a + b * c,
          `الضرب قبل الجمع: ${b} × ${c} = ${b * c}، ثم ${a} + ${b * c} = ${a + b * c}.`,
        );
      }
      if (t === 1) {
        const d = rng.int(5, 20);
        return inputQ(
          `احسب: ${a} + ${b} × ${c} − ${d}`,
          a + b * c - d,
          `الضرب أولًا: ${b} × ${c} = ${b * c}، ثم ${a} + ${b * c} − ${d} = ${a + b * c - d}.`,
        );
      }
      return inputQ(
        `احسب: (${a} + ${b}) × ${c}`,
        (a + b) * c,
        `الأقواس أولًا: ${a} + ${b} = ${a + b}، ثم ${a + b} × ${c} = ${(a + b) * c}.`,
      );
    },
  },
  {
    id: 'int-parentheses',
    topic: 'integers',
    build(rng, difficulty) {
      const t = tier(difficulty);
      const a = rng.int(10, 35);
      const b = rng.int(2, 12);
      const c = rng.int(3, 9);
      const d = rng.int(4, 20);
      if (t === 0) {
        return inputQ(
          `احسب: (${a} − ${b}) × ${c}`,
          (a - b) * c,
          `الأقواس أولًا: ${a} − ${b} = ${a - b}، ثم ${a - b} × ${c} = ${(a - b) * c}.`,
        );
      }
      if (t === 1) {
        return inputQ(
          `احسب: (${a} + ${b}) × ${c} − ${d}`,
          (a + b) * c - d,
          `الأقواس: ${a} + ${b} = ${a + b}، ثم ${a + b} × ${c} = ${(a + b) * c}، وأخيرًا − ${d} = ${(a + b) * c - d}.`,
        );
      }
      return inputQ(
        `احسب: (${a} − ${b}) × (${c} + ${d})`,
        (a - b) * (c + d),
        `كل قوس أولًا: ${a} − ${b} = ${a - b} و${c} + ${d} = ${c + d}، ثم ${a - b} × ${c + d} = ${(a - b) * (c + d)}.`,
      );
    },
  },
  {
    id: 'int-powers',
    topic: 'integers',
    build(rng, difficulty) {
      const t = tier(difficulty);
      const a = rng.int(2, t === 0 ? 6 : 9);
      const b = rng.int(2, t === 0 ? 5 : 7);
      if (t === 0) {
        return inputQ(
          `احسب: ${a}² + ${b}²`,
          a * a + b * b,
          `${a}² = ${a * a} و${b}² = ${b * b}، والمجموع ${a * a + b * b}.`,
        );
      }
      if (t === 1) {
        return inputQ(
          `احسب: ${a}³ − ${b}²`,
          a * a * a - b * b,
          `${a}³ = ${a * a * a} و${b}² = ${b * b}، إذن ${a * a * a} − ${b * b} = ${a * a * a - b * b}.`,
        );
      }
      const c = rng.int(2, 4);
      return inputQ(
        `احسب: ${a}² + ${c}³`,
        a * a + c * c * c,
        `${a}² = ${a * a} و${c}³ = ${c * c * c}، والمجموع ${a * a + c * c * c}.`,
      );
    },
  },
  {
    id: 'int-word',
    topic: 'integers',
    build(rng, difficulty) {
      const shelves = rng.int(3, tier(difficulty) === 0 ? 6 : 9);
      const perShelf = rng.int(4, tier(difficulty) === 0 ? 8 : 12);
      const total = shelves * perShelf;
      const borrowed = rng.int(5, Math.max(6, total - 4));
      return inputQ(
        `في مكتبة ${shelves} رفوف، على كل رف ${perShelf} كتب. استُعير ${borrowed} كتابًا. كم كتابًا بقي؟`,
        total - borrowed,
        `عدد الكتب أولًا: ${shelves} × ${perShelf} = ${total}، ثم نطرح المستعار: ${total} − ${borrowed} = ${total - borrowed}.`,
      );
    },
  },
];

/* ------------------------------------------------------------------ */
/* Fractions                                                           */
/* ------------------------------------------------------------------ */

function simpleFraction(rng: Rng, maxDenominator: number): [number, number] {
  const denominator = rng.int(2, maxDenominator);
  const numerator = rng.int(1, denominator - 1);
  return [numerator, denominator];
}

const fractionTemplates: Template[] = [
  {
    id: 'frac-simplify',
    topic: 'fractions',
    build(rng, difficulty) {
      const [p, q] = simpleFraction(rng, tier(difficulty) === 0 ? 6 : 10);
      const factor = rng.int(2, tier(difficulty) === 0 ? 5 : 9);
      const numerator = p * factor;
      const denominator = q * factor;
      const divisor = gcd(numerator, denominator);
      return inputQ(
        `اختزل الكسر ${fractionPrompt(numerator, denominator)}`,
        formatFraction(numerator, denominator),
        `أكبر قاسم مشترك بين ${numerator} و${denominator} هو ${divisor}؛ نقسم البسط والمقام عليه فنحصل على ${formatFraction(numerator, denominator)}.`,
      );
    },
  },
  {
    id: 'frac-add-same',
    topic: 'fractions',
    build(rng, difficulty) {
      const denominator = rng.int(4, tier(difficulty) === 0 ? 8 : 14);
      const a = rng.int(1, denominator - 1);
      const b = rng.int(1, denominator - 1);
      const sum = a + b;
      return inputQ(
        `احسب: ${a}/${denominator} + ${b}/${denominator}`,
        formatFraction(sum, denominator),
        `المقام مشترك، فنجمع البسطين: ${a} + ${b} = ${sum}، والناتج ${formatFraction(sum, denominator)}.`,
      );
    },
  },
  {
    id: 'frac-add-different',
    topic: 'fractions',
    build(rng, difficulty) {
      const max = tier(difficulty) === 0 ? 6 : 9;
      const d1 = rng.int(2, max);
      let d2 = rng.int(2, max);
      if (d2 === d1) d2 = (d2 % max) + 1;
      const n1 = rng.int(1, d1 - 1);
      const n2 = rng.int(1, d2 - 1);
      const common = lcm(d1, d2);
      const numerator = n1 * (common / d1) + n2 * (common / d2);
      return inputQ(
        `احسب: ${n1}/${d1} + ${n2}/${d2}`,
        formatFraction(numerator, common),
        `نوحّد المقام إلى ${common}: ${n1}/${d1} = ${n1 * (common / d1)}/${common} و${n2}/${d2} = ${n2 * (common / d2)}/${common}، ثم نجمع البسطين فنجد ${formatFraction(numerator, common)}.`,
      );
    },
  },
  {
    id: 'frac-subtract',
    topic: 'fractions',
    build(rng, difficulty) {
      const max = tier(difficulty) === 0 ? 6 : 10;
      let d1 = rng.int(2, max);
      let d2 = rng.int(2, max);
      if (d2 === d1) d2 = (d2 % max) + 1;
      let n1 = rng.int(1, d1 - 1);
      let n2 = rng.int(1, d2 - 1);
      if (n1 / d1 < n2 / d2) {
        [n1, d1, n2, d2] = [n2, d2, n1, d1];
      }
      const common = lcm(d1, d2);
      const numerator = n1 * (common / d1) - n2 * (common / d2);
      return inputQ(
        `احسب: ${n1}/${d1} − ${n2}/${d2}`,
        formatFraction(numerator, common),
        `نوحّد المقام إلى ${common}، ثم نطرح البسطين: ${n1 * (common / d1)} − ${n2 * (common / d2)} = ${numerator}، والناتج ${formatFraction(numerator, common)}.`,
      );
    },
  },
  {
    id: 'frac-multiply',
    topic: 'fractions',
    build(rng, difficulty) {
      const max = tier(difficulty) === 0 ? 6 : 10;
      const [a, b] = simpleFraction(rng, max);
      const [c, d] = simpleFraction(rng, max);
      return inputQ(
        `احسب: ${a}/${b} × ${c}/${d}`,
        formatFraction(a * c, b * d),
        `نضرب البسط في البسط والمقام في المقام: ${a} × ${c} = ${a * c} و${b} × ${d} = ${b * d}، ثم نختزل إلى ${formatFraction(a * c, b * d)}.`,
      );
    },
  },
  {
    id: 'frac-divide',
    topic: 'fractions',
    build(rng, difficulty) {
      const max = tier(difficulty) === 0 ? 6 : 9;
      const [a, b] = simpleFraction(rng, max);
      const [c, d] = simpleFraction(rng, max);
      return inputQ(
        `احسب: ${a}/${b} ÷ ${c}/${d}`,
        formatFraction(a * d, b * c),
        `القسمة على كسر تعني الضرب في مقلوبه: ${a}/${b} × ${d}/${c} = ${formatFraction(a * d, b * c)}.`,
      );
    },
  },
  {
    id: 'frac-of-number',
    topic: 'fractions',
    build(rng, difficulty) {
      const denominator = rng.int(3, tier(difficulty) === 0 ? 6 : 10);
      const numerator = rng.int(1, denominator - 1);
      const multiplier = rng.int(2, tier(difficulty) === 0 ? 6 : 12);
      const whole = denominator * multiplier;
      const answer = numerator * multiplier;
      return inputQ(
        `ما قيمة ${numerator}/${denominator} من ${whole}؟`,
        answer,
        `نقسم ${whole} على ${denominator} فنحصل على ${whole / denominator}، ثم نضرب في ${numerator}: ${whole / denominator} × ${numerator} = ${answer}.`,
      );
    },
  },
  {
    id: 'frac-compare',
    topic: 'fractions',
    build(rng, difficulty) {
      const max = tier(difficulty) === 0 ? 7 : 11;
      const [a, b] = simpleFraction(rng, max);
      let [c, d] = simpleFraction(rng, max);
      if (a === c && b === d) c = Math.max(1, c - 1);
      const left = a * d;
      const right = c * b;
      const correct = left < right ? '<' : left > right ? '>' : '=';
      return choiceQ(
        rng,
        `قارن بين الكسرين: ${a}/${b} ○ ${c}/${d}`,
        correct,
        ['<', '>', '='],
        `بضرب التبادل: ${a} × ${d} = ${left} و${c} × ${b} = ${right}، إذن ${a}/${b} ${correct} ${c}/${d}.`,
      );
    },
  },
  {
    id: 'frac-mixed',
    topic: 'fractions',
    build(rng, difficulty) {
      const whole = rng.int(1, tier(difficulty) === 0 ? 4 : 8);
      const denominator = rng.int(2, tier(difficulty) === 0 ? 6 : 10);
      const numerator = rng.int(1, denominator - 1);
      const improper = whole * denominator + numerator;
      return inputQ(
        `حوّل العدد الكسري ${whole} ${numerator}/${denominator} إلى كسر غير فعلي.`,
        formatFraction(improper, denominator),
        `نضرب الجزء الصحيح في المقام: ${whole} × ${denominator} = ${whole * denominator}، ثم نضيف البسط: ${whole * denominator} + ${numerator} = ${improper}، فيصبح الكسر ${formatFraction(improper, denominator)}.`,
      );
    },
  },
];

/* ------------------------------------------------------------------ */
/* Negative numbers                                                    */
/* ------------------------------------------------------------------ */

const negativeTemplates: Template[] = [
  {
    id: 'neg-absolute',
    topic: 'negatives',
    build(rng, difficulty) {
      const magnitude = rng.int(3, tier(difficulty) === 0 ? 20 : 60);
      const negative = rng.chance(0.75) || tier(difficulty) > 0;
      const value = negative ? -magnitude : magnitude;
      return inputQ(
        `ما قيمة |${minus(value)}|؟`,
        magnitude,
        `القيمة المطلقة هي البعد عن الصفر، لذلك |${minus(value)}| = ${magnitude}.`,
      );
    },
  },
  {
    id: 'neg-compare',
    topic: 'negatives',
    build(rng, difficulty) {
      const max = tier(difficulty) === 0 ? 15 : 50;
      const a = rng.int(-max, max);
      let b = rng.int(-max, max);
      if (b === a) b = a + 1;
      const correct = a < b ? '<' : a > b ? '>' : '=';
      return choiceQ(
        rng,
        `قارن بين العددين: ${minus(a)} ○ ${minus(b)}`,
        correct,
        ['<', '>', '='],
        `على خط الأعداد، كل عدد أصغر يقع إلى اليسار؛ إذن ${minus(a)} ${correct} ${minus(b)}.`,
      );
    },
  },
  {
    id: 'neg-add',
    topic: 'negatives',
    build(rng, difficulty) {
      const a = rng.int(3, tier(difficulty) === 0 ? 20 : 55);
      const b = rng.int(3, tier(difficulty) === 0 ? 20 : 55);
      if (tier(difficulty) === 0) {
        return inputQ(
          `احسب: (${minus(-a)}) + ${b}`,
          -a + b,
          `نبدأ من ${minus(-a)} ونتحرك ${b} خطوات إلى اليمين، فنصل إلى ${minus(-a + b)}.`,
        );
      }
      return inputQ(
        `احسب: (${minus(-a)}) + (${minus(-b)})`,
        -a - b,
        `جمع عددين سالبين: نجمع القيمتين ونضع الإشارة السالبة، ${a} + ${b} = ${a + b}، إذن الناتج ${minus(-a - b)}.`,
      );
    },
  },
  {
    id: 'neg-subtract',
    topic: 'negatives',
    build(rng, difficulty) {
      const a = rng.int(4, tier(difficulty) === 0 ? 20 : 50);
      const b = rng.int(2, tier(difficulty) === 0 ? 15 : 40);
      if (tier(difficulty) === 0) {
        return inputQ(
          `احسب: ${a} − (${minus(-b)})`,
          a + b,
          `طرح عدد سالب يعادل الجمع: ${a} − (${minus(-b)}) = ${a} + ${b} = ${a + b}.`,
        );
      }
      return inputQ(
        `احسب: (${minus(-a)}) − ${b}`,
        -a - b,
        `نطرح ${b} من ${minus(-a)}، فيزداد البعد عن الصفر: الناتج ${minus(-a - b)}.`,
      );
    },
  },
  {
    id: 'neg-multiply',
    topic: 'negatives',
    build(rng, difficulty) {
      const a = rng.int(2, tier(difficulty) === 0 ? 8 : 12);
      const b = rng.int(2, tier(difficulty) === 0 ? 8 : 12);
      const bothNegative = rng.chance(0.5);
      const right = bothNegative ? -b : b;
      const answer = -a * right;
      return inputQ(
        `احسب: (${minus(-a)}) × (${minus(right)})`,
        answer,
        bothNegative
          ? `سالب × سالب = موجب، إذن ${a} × ${b} = ${answer}.`
          : `سالب × موجب = سالب، إذن ${a} × ${b} = ${a * b} والإشارة سالبة: ${minus(answer)}.`,
      );
    },
  },
  {
    id: 'neg-divide',
    topic: 'negatives',
    build(rng, difficulty) {
      const divisor = rng.int(2, tier(difficulty) === 0 ? 8 : 12);
      const quotient = rng.int(2, tier(difficulty) === 0 ? 9 : 14);
      const dividend = -(divisor * quotient);
      return inputQ(
        `احسب: (${minus(dividend)}) ÷ (${minus(-divisor)})`,
        quotient,
        `سالب ÷ سالب = موجب، و${divisor * quotient} ÷ ${divisor} = ${quotient}.`,
      );
    },
  },
  {
    id: 'neg-temperature',
    topic: 'negatives',
    build(rng, difficulty) {
      const start = -rng.int(2, tier(difficulty) === 0 ? 12 : 30);
      const change = rng.int(3, tier(difficulty) === 0 ? 15 : 35);
      const rise = rng.chance(0.6);
      const end = rise ? start + change : start - change;
      return inputQ(
        `كانت درجة الحرارة ${minus(start)}°، ثم ${rise ? 'ارتفعت' : 'انخفضت'} ${change}°. ما درجة الحرارة الجديدة؟`,
        end,
        `${rise ? 'الارتفاع' : 'الانخفاض'} يعني ${rise ? '+' : '−'}${change}: ${minus(start)} ${rise ? '+' : '−'} ${change} = ${minus(end)}°.`,
      );
    },
  },
  {
    id: 'neg-distance',
    topic: 'negatives',
    build(rng, difficulty) {
      const a = rng.int(2, tier(difficulty) === 0 ? 15 : 45);
      const b = rng.int(2, tier(difficulty) === 0 ? 15 : 45);
      return inputQ(
        `ما المسافة بين ${minus(-a)} و${b} على خط الأعداد؟`,
        a + b,
        `المسافة هي الفرق بين القيمتين: ${b} − (${minus(-a)}) = ${b} + ${a} = ${a + b}.`,
      );
    },
  },
  {
    id: 'neg-order',
    topic: 'negatives',
    build(rng, difficulty) {
      const max = tier(difficulty) === 0 ? 15 : 45;
      const values = new Set<number>();
      while (values.size < 3) values.add(rng.int(-max, max));
      const list = [...values];
      const smallest = [...list].sort((x, y) => x - y)[0] as number;
      return choiceQ(
        rng,
        'أي الأعداد التالية هو الأصغر؟',
        minus(smallest),
        list.map(minus),
        `الأصغر هو الأبعد إلى اليسار على خط الأعداد: ${minus(smallest)}.`,
      );
    },
  },
];

/* ------------------------------------------------------------------ */
/* Algebra                                                             */
/* ------------------------------------------------------------------ */

const algebraTemplates: Template[] = [
  {
    id: 'alg-evaluate',
    topic: 'algebra',
    build(rng, difficulty) {
      const coefficient = rng.int(2, tier(difficulty) === 0 ? 5 : 9);
      const constant = rng.int(1, tier(difficulty) === 0 ? 10 : 25);
      const value = rng.int(2, tier(difficulty) === 0 ? 8 : 15);
      const negative = tier(difficulty) > 1 && rng.chance(0.5);
      const x = negative ? -value : value;
      const answer = coefficient * x + constant;
      return inputQ(
        `إذا كانت x = ${minus(x)}، فما قيمة ${coefficient}x + ${constant}؟`,
        answer,
        `نعوّض: ${coefficient} × (${minus(x)}) + ${constant} = ${minus(coefficient * x)} + ${constant} = ${minus(answer)}.`,
      );
    },
  },
  {
    id: 'alg-evaluate-two',
    topic: 'algebra',
    build(rng, difficulty) {
      const a = rng.int(2, tier(difficulty) === 0 ? 6 : 10);
      const b = rng.int(1, tier(difficulty) === 0 ? 6 : 12);
      const x = rng.int(2, tier(difficulty) === 0 ? 7 : 12);
      const y = rng.int(1, tier(difficulty) === 0 ? 7 : 12);
      return inputQ(
        `إذا كانت a = ${a} وb = ${b}، فما قيمة ${x}a − ${y}b؟`,
        x * a - y * b,
        `نعوّض: ${x} × ${a} − ${y} × ${b} = ${x * a} − ${y * b} = ${minus(x * a - y * b)}.`,
      );
    },
  },
  {
    id: 'alg-like-terms',
    topic: 'algebra',
    build(rng, difficulty) {
      const a = rng.int(2, 9);
      const b = rng.int(1, 8);
      const c = rng.int(2, 12) * (tier(difficulty) === 0 ? 1 : -1);
      const coefficient = a + b;
      const sign = c < 0 ? '−' : '+';
      const correct = `${coefficient}x ${sign} ${Math.abs(c)}`;
      return choiceQ(
        rng,
        `بسّط التعبير: ${a}x + ${b}x ${sign} ${Math.abs(c)}`,
        correct,
        [
          `${a + b + c}x`,
          `${coefficient}x ${c < 0 ? '+' : '−'} ${Math.abs(c)}`,
          `${a * b}x ${sign} ${Math.abs(c)}`,
        ],
        `نجمع الحدود المتشابهة: ${a}x + ${b}x = ${coefficient}x، ويبقى الحد الثابت كما هو، فيصبح ${correct}.`,
      );
    },
  },
  {
    id: 'alg-translate',
    topic: 'algebra',
    build(rng, difficulty) {
      const value = rng.int(2, tier(difficulty) === 0 ? 8 : 15);
      const correct = `2x + ${value}`;
      return choiceQ(
        rng,
        `أي تعبير يمثّل: «ضعف عدد مضافًا إليه ${value}»؟`,
        correct,
        [`2x − ${value}`, `x + ${value}`, `${value}x + 2`],
        `ضعف العدد هو 2x، ونضيف ${value}، فيكون التعبير ${correct}.`,
      );
    },
  },
  {
    id: 'alg-coefficient',
    topic: 'algebra',
    build(rng, difficulty) {
      const coefficient = rng.int(2, tier(difficulty) === 0 ? 9 : 15);
      const constant = rng.int(1, 12);
      return inputQ(
        `ما معامل x في التعبير ${coefficient}x + ${constant}؟`,
        coefficient,
        `المعامل هو العدد المضروب في x، وهو ${coefficient}.`,
      );
    },
  },
  {
    id: 'alg-constant',
    topic: 'algebra',
    build(rng, difficulty) {
      const coefficient = rng.int(2, 9);
      const constant = rng.int(1, tier(difficulty) === 0 ? 12 : 25) * (rng.chance(0.5) ? -1 : 1);
      const sign = constant < 0 ? '−' : '+';
      return inputQ(
        `ما الحد الثابت في التعبير ${coefficient}x ${sign} ${Math.abs(constant)}؟`,
        minus(constant),
        `الحد الثابت هو العدد الذي لا يحتوي على x، وهو ${minus(constant)}.`,
      );
    },
  },
  {
    id: 'alg-perimeter',
    topic: 'algebra',
    build(rng, difficulty) {
      const side = rng.int(2, tier(difficulty) === 0 ? 6 : 12);
      const correct = `2x + ${2 * side}`;
      return choiceQ(
        rng,
        `مستطيل طوله x وعرضه ${side}. ما محيطه؟`,
        correct,
        [`x + ${side}`, `4x + ${side}`, `2x + ${side}`],
        `المحيط = 2 × (الطول + العرض) = 2 × (x + ${side}) = ${correct}.`,
      );
    },
  },
];

/* ------------------------------------------------------------------ */
/* Percent and ratio                                                   */
/* ------------------------------------------------------------------ */

const percentTemplates: Template[] = [
  {
    id: 'pct-of',
    topic: 'percent',
    build(rng, difficulty) {
      const percent = rng.pick(tier(difficulty) === 0 ? [10, 25, 50] : [10, 20, 25, 50, 75]);
      const multiplier = rng.int(1, tier(difficulty) === 0 ? 6 : 12);
      const whole = 100 * multiplier;
      return inputQ(
        `ما قيمة ${percent}% من ${whole}؟`,
        (percent / 100) * whole,
        `${percent}% تعني ${percent}/100. نحسب ${whole} × ${percent} ÷ 100 = ${(percent / 100) * whole}.`,
      );
    },
  },
  {
    id: 'pct-from-fraction',
    topic: 'percent',
    build(rng) {
      const [numerator, denominator] = rng.pick([
        [1, 4],
        [3, 4],
        [1, 2],
        [1, 5],
        [2, 5],
        [3, 5],
        [1, 10],
        [7, 10],
      ] as const);
      const percent = (numerator / denominator) * 100;
      return inputQ(
        `حوّل الكسر ${numerator}/${denominator} إلى نسبة مئوية.`,
        `${percent}%`,
        `${numerator}/${denominator} = ${percent / 100} = ${percent}%.`,
      );
    },
  },
  {
    id: 'pct-from-decimal',
    topic: 'percent',
    build(rng, difficulty) {
      const percent = rng.pick(tier(difficulty) === 0 ? [10, 25, 50, 75] : [5, 12, 35, 48, 60, 85]);
      const value = percent / 100;
      return inputQ(
        `حوّل العدد العشري ${value} إلى نسبة مئوية.`,
        `${percent}%`,
        `نضرب في 100: ${value} × 100 = ${percent}، إذن ${percent}%.`,
      );
    },
  },
  {
    id: 'pct-increase',
    topic: 'percent',
    build(rng, difficulty) {
      const base = rng.int(4, tier(difficulty) === 0 ? 15 : 40) * 10;
      const percent = rng.pick([10, 20, 25, 50]);
      const increase = (base * percent) / 100;
      return inputQ(
        `ارتفع سعر سلعة من ${base} إلى سعر أعلى بنسبة ${percent}%. ما السعر الجديد؟`,
        base + increase,
        `قيمة الزيادة ${base} × ${percent} ÷ 100 = ${increase}، والسعر الجديد ${base} + ${increase} = ${base + increase}.`,
      );
    },
  },
  {
    id: 'pct-decrease',
    topic: 'percent',
    build(rng, difficulty) {
      const base = rng.int(4, tier(difficulty) === 0 ? 15 : 40) * 10;
      const percent = rng.pick([10, 20, 25, 50]);
      const decrease = (base * percent) / 100;
      return inputQ(
        `انخفض سعر سلعة من ${base} بنسبة ${percent}%. ما السعر الجديد؟`,
        base - decrease,
        `قيمة النقص ${base} × ${percent} ÷ 100 = ${decrease}، والسعر الجديد ${base} − ${decrease} = ${base - decrease}.`,
      );
    },
  },
  {
    id: 'pct-find-whole',
    topic: 'percent',
    build(rng, difficulty) {
      const whole = rng.int(2, tier(difficulty) === 0 ? 10 : 25) * 20;
      const percent = rng.pick([10, 20, 25, 50]);
      const part = (whole * percent) / 100;
      return inputQ(
        `${part} هو ${percent}% من أي عدد؟`,
        whole,
        `إذا كان ${part} يمثّل ${percent}%، فالعدد الكلي = ${part} × 100 ÷ ${percent} = ${whole}.`,
      );
    },
  },
  {
    id: 'pct-ratio',
    topic: 'percent',
    build(rng, difficulty) {
      const a = rng.int(2, 9);
      const b = rng.int(2, 9);
      if (a === b) {
        return inputQ(`بسّط النسبة ${a * 2}:${b * 2}`, `${a}:${b}`, `القاسم المشترك 2، فتصبح النسبة ${a}:${b}.`);
      }
      const factor = rng.int(2, tier(difficulty) === 0 ? 4 : 8);
      const divisor = gcd(a, b);
      return inputQ(
        `بسّط النسبة ${a * factor}:${b * factor}`,
        `${a / divisor}:${b / divisor}`,
        `نقسم الحدين على القاسم المشترك ${factor}، فتصبح النسبة ${a}:${b}${divisor > 1 ? `، ثم نختزلها بالقسمة على ${divisor} إلى ${a / divisor}:${b / divisor}` : ''}.`,
      );
    },
  },
];

/* ------------------------------------------------------------------ */
/* Geometry                                                            */
/* ------------------------------------------------------------------ */

const geometryTemplates: Template[] = [
  {
    id: 'geo-complement',
    topic: 'geometry',
    build(rng, difficulty) {
      const angle = rng.int(15, tier(difficulty) === 0 ? 75 : 85);
      return inputQ(
        `ما قياس الزاوية المتتامة مع زاوية قياسها ${angle}°؟`,
        90 - angle,
        `الزاويتان المتتامتان مجموع قياسيهما 90°، إذن 90 − ${angle} = ${90 - angle}°.`,
      );
    },
  },
  {
    id: 'geo-supplement',
    topic: 'geometry',
    build(rng, difficulty) {
      const angle = rng.int(15, tier(difficulty) === 0 ? 150 : 165);
      return inputQ(
        `ما قياس الزاوية المتكاملة مع زاوية قياسها ${angle}°؟`,
        180 - angle,
        `الزاويتان المتكاملتان مجموع قياسيهما 180°، إذن 180 − ${angle} = ${180 - angle}°.`,
      );
    },
  },
  {
    id: 'geo-triangle-angle',
    topic: 'geometry',
    build(rng, difficulty) {
      const a = rng.int(25, 80);
      const b = rng.int(25, 140 - a);
      return inputQ(
        `في مثلث زاويتان قياساهما ${a}° و${b}°. ما قياس الزاوية الثالثة؟`,
        180 - a - b,
        `مجموع زوايا المثلث 180°: 180 − ${a} − ${b} = ${180 - a - b}°.`,
      );
    },
  },
  {
    id: 'geo-rect-area',
    topic: 'geometry',
    build(rng, difficulty) {
      const length = rng.int(3, tier(difficulty) === 0 ? 12 : 25);
      const width = rng.int(2, tier(difficulty) === 0 ? 9 : 18);
      return inputQ(
        `مستطيل طوله ${length} سم وعرضه ${width} سم. ما مساحته بالسنتيمتر المربع؟`,
        length * width,
        `مساحة المستطيل = الطول × العرض = ${length} × ${width} = ${length * width} سم².`,
      );
    },
  },
  {
    id: 'geo-rect-perimeter',
    topic: 'geometry',
    build(rng, difficulty) {
      const length = rng.int(3, tier(difficulty) === 0 ? 12 : 25);
      const width = rng.int(2, tier(difficulty) === 0 ? 9 : 18);
      return inputQ(
        `مستطيل طوله ${length} سم وعرضه ${width} سم. ما محيطه بالسنتيمتر؟`,
        2 * (length + width),
        `محيط المستطيل = 2 × (الطول + العرض) = 2 × (${length} + ${width}) = ${2 * (length + width)} سم.`,
      );
    },
  },
  {
    id: 'geo-triangle-area',
    topic: 'geometry',
    build(rng, difficulty) {
      const base = rng.int(4, tier(difficulty) === 0 ? 12 : 24);
      const height = rng.int(2, tier(difficulty) === 0 ? 8 : 16) * 2;
      return inputQ(
        `مثلث قاعدته ${base} سم وارتفاعه ${height} سم. ما مساحته بالسنتيمتر المربع؟`,
        (base * height) / 2,
        `مساحة المثلث = القاعدة × الارتفاع ÷ 2 = ${base} × ${height} ÷ 2 = ${(base * height) / 2} سم².`,
      );
    },
  },
  {
    id: 'geo-parallelogram',
    topic: 'geometry',
    build(rng, difficulty) {
      const base = rng.int(4, tier(difficulty) === 0 ? 12 : 22);
      const height = rng.int(3, tier(difficulty) === 0 ? 9 : 15);
      return inputQ(
        `متوازي أضلاع قاعدته ${base} سم وارتفاعه ${height} سم. ما مساحته بالسنتيمتر المربع؟`,
        base * height,
        `مساحة متوازي الأضلاع = القاعدة × الارتفاع = ${base} × ${height} = ${base * height} سم².`,
      );
    },
  },
  {
    id: 'geo-circle-circumference',
    topic: 'geometry',
    build(rng, difficulty) {
      const radius = rng.int(2, tier(difficulty) === 0 ? 8 : 15);
      const answer = 2 * 3.14 * radius;
      return inputQ(
        `دائرة نصف قطرها ${radius} سم. ما محيطها؟ استخدم π ≈ 3.14.`,
        decimal(answer),
        `المحيط = 2 × π × نصف القطر ≈ 2 × 3.14 × ${radius} = ${decimal(answer)} سم.`,
      );
    },
  },
  {
    id: 'geo-circle-area',
    topic: 'geometry',
    build(rng, difficulty) {
      const radius = rng.int(2, tier(difficulty) === 0 ? 8 : 12);
      const answer = 3.14 * radius * radius;
      return inputQ(
        `دائرة نصف قطرها ${radius} سم. ما مساحتها؟ استخدم π ≈ 3.14.`,
        decimal(answer),
        `المساحة = π × نصف القطر² ≈ 3.14 × ${radius} × ${radius} = ${decimal(answer)} سم².`,
      );
    },
  },
  {
    id: 'geo-volume',
    topic: 'geometry',
    build(rng, difficulty) {
      const length = rng.int(2, 10);
      const width = rng.int(2, 8);
      const height = rng.int(2, tier(difficulty) === 0 ? 6 : 12);
      const answer = length * width * height;
      return inputQ(
        `صندوق على شكل متوازي مستطيلات أبعاده ${length} سم × ${width} سم × ${height} سم. ما حجمه بالسنتيمتر المكعب؟`,
        answer,
        `الحجم = الطول × العرض × الارتفاع = ${length} × ${width} × ${height} = ${answer} سم³.`,
      );
    },
  },
  {
    id: 'geo-trapezoid',
    topic: 'geometry',
    build(rng, difficulty) {
      const a = rng.int(4, 12);
      let b = rng.int(4, 14);
      if ((a + b) % 2 !== 0) b += 1;
      const height = rng.int(2, tier(difficulty) === 0 ? 6 : 10) * 2;
      const answer = ((a + b) / 2) * height;
      return inputQ(
        `شبه منحرف قاعدتاه ${a} سم و${b} سم وارتفاعه ${height} سم. ما مساحته بالسنتيمتر المربع؟`,
        answer,
        `المساحة = (القاعدة الأولى + الثانية) ÷ 2 × الارتفاع = (${a} + ${b}) ÷ 2 × ${height} = ${answer} سم².`,
      );
    },
  },
];

/* ------------------------------------------------------------------ */
/* Equations                                                           */
/* ------------------------------------------------------------------ */

const equationTemplates: Template[] = [
  {
    id: 'eq-add',
    topic: 'equations',
    build(rng, difficulty) {
      const x = rng.int(3, tier(difficulty) === 0 ? 20 : 60);
      const a = rng.int(2, tier(difficulty) === 0 ? 15 : 40);
      return inputQ(
        `حل المعادلة: x + ${a} = ${x + a}`,
        x,
        `نطرح ${a} من الطرفين: x = ${x + a} − ${a} = ${x}.`,
      );
    },
  },
  {
    id: 'eq-subtract',
    topic: 'equations',
    build(rng, difficulty) {
      const x = rng.int(3, tier(difficulty) === 0 ? 20 : 60);
      const a = rng.int(2, tier(difficulty) === 0 ? 15 : 40);
      return inputQ(
        `حل المعادلة: x − ${a} = ${x - a}`,
        x,
        `نضيف ${a} إلى الطرفين: x = ${x - a} + ${a} = ${x}.`,
      );
    },
  },
  {
    id: 'eq-multiply',
    topic: 'equations',
    build(rng, difficulty) {
      const x = rng.int(2, tier(difficulty) === 0 ? 10 : 20);
      const a = rng.int(2, tier(difficulty) === 0 ? 7 : 12);
      return inputQ(
        `حل المعادلة: ${a}x = ${a * x}`,
        x,
        `نقسم الطرفين على ${a}: x = ${a * x} ÷ ${a} = ${x}.`,
      );
    },
  },
  {
    id: 'eq-divide',
    topic: 'equations',
    build(rng, difficulty) {
      const x = rng.int(2, tier(difficulty) === 0 ? 9 : 18);
      const a = rng.int(2, tier(difficulty) === 0 ? 8 : 15);
      return inputQ(
        `حل المعادلة: x ÷ ${a} = ${x}`,
        x * a,
        `نضرب الطرفين في ${a}: x = ${x} × ${a} = ${x * a}.`,
      );
    },
  },
  {
    id: 'eq-two-plus',
    topic: 'equations',
    build(rng, difficulty) {
      const x = rng.int(2, tier(difficulty) === 0 ? 10 : 20);
      const a = rng.int(2, tier(difficulty) === 0 ? 6 : 11);
      const b = rng.int(2, tier(difficulty) === 0 ? 12 : 30);
      return inputQ(
        `حل المعادلة: ${a}x + ${b} = ${a * x + b}`,
        x,
        `نطرح ${b} أولًا: ${a}x = ${a * x + b - b}؛ ثم نقسم على ${a}: x = ${a * x} ÷ ${a} = ${x}.`,
      );
    },
  },
  {
    id: 'eq-two-minus',
    topic: 'equations',
    build(rng, difficulty) {
      const x = rng.int(4, tier(difficulty) === 0 ? 12 : 25);
      const a = rng.int(2, tier(difficulty) === 0 ? 6 : 11);
      const b = rng.int(2, Math.min(a * x - 1, tier(difficulty) === 0 ? 12 : 30));
      return inputQ(
        `حل المعادلة: ${a}x − ${b} = ${a * x - b}`,
        x,
        `نضيف ${b} للطرفين: ${a}x = ${a * x}؛ ثم نقسم على ${a}: x = ${x}.`,
      );
    },
  },
  {
    id: 'eq-minus-x',
    topic: 'equations',
    build(rng, difficulty) {
      const x = rng.int(4, tier(difficulty) === 0 ? 14 : 30);
      const a = x + rng.int(3, tier(difficulty) === 0 ? 10 : 25);
      return inputQ(
        `حل المعادلة: ${a} − x = ${a - x}`,
        x,
        `ننقل x: ${a} = ${a - x} + x، ثم نطرح ${a - x} من ${a}: x = ${a} − ${a - x} = ${x}.`,
      );
    },
  },
  {
    id: 'eq-parentheses',
    topic: 'equations',
    build(rng, difficulty) {
      const x = rng.int(2, tier(difficulty) === 0 ? 9 : 16);
      const a = rng.int(2, tier(difficulty) === 0 ? 6 : 10);
      const factor = rng.int(2, 4);
      return inputQ(
        `حل المعادلة: ${factor}(x + ${a}) = ${factor * (x + a)}`,
        x,
        `نقسم الطرفين على ${factor}: x + ${a} = ${x + a}؛ ثم نطرح ${a}: x = ${x}.`,
      );
    },
  },
  {
    id: 'eq-word',
    topic: 'equations',
    build(rng, difficulty) {
      const x = rng.int(5, tier(difficulty) === 0 ? 20 : 55);
      const a = rng.int(3, tier(difficulty) === 0 ? 12 : 30);
      return inputQ(
        `عدد إذا أضفنا إليه ${a} حصلنا على ${x + a}. ما العدد؟`,
        x,
        `نكتب المعادلة x + ${a} = ${x + a}، ثم نطرح ${a}: x = ${x + a} − ${a} = ${x}.`,
      );
    },
  },
  {
    id: 'eq-fraction',
    topic: 'equations',
    build(rng, difficulty) {
      const x = rng.int(2, tier(difficulty) === 0 ? 9 : 18);
      const a = rng.int(2, tier(difficulty) === 0 ? 8 : 15);
      const b = rng.int(1, 15);
      return inputQ(
        `حل المعادلة: x ÷ ${a} + ${b} = ${x + b}`,
        x * a,
        `نطرح ${b}: x ÷ ${a} = ${x}؛ ثم نضرب في ${a}: x = ${x * a}.`,
      );
    },
  },
];

/* ------------------------------------------------------------------ */
/* Statistics and probability                                          */
/* ------------------------------------------------------------------ */

const statsTemplates: Template[] = [
  {
    id: 'stat-mean',
    topic: 'stats',
    build(rng, difficulty) {
      const mean = rng.int(6, tier(difficulty) === 0 ? 20 : 40);
      const offsets = tier(difficulty) === 0 ? [-3, -1, 1, 3] : [-5, -2, 1, 3, 3];
      const values = rng.shuffle(offsets.map((offset) => mean + offset));
      return inputQ(
        `ما المتوسط الحسابي للقيم: ${values.join('، ')}؟`,
        mean,
        `مجموع القيم ${values.reduce((sum, value) => sum + value, 0)}، وعددها ${values.length}، فالمتوسط = ${values.reduce((sum, value) => sum + value, 0)} ÷ ${values.length} = ${mean}.`,
      );
    },
  },
  {
    id: 'stat-median-odd',
    topic: 'stats',
    build(rng, difficulty) {
      const values = new Set<number>();
      while (values.size < 5) values.add(rng.int(2, tier(difficulty) === 0 ? 25 : 60));
      const list = [...values];
      const sorted = [...list].sort((a, b) => a - b);
      const median = sorted[2] as number;
      return inputQ(
        `ما وسيط القيم: ${list.join('، ')}؟`,
        median,
        `نرتّب القيم: ${sorted.join('، ')}، والوسيط هو القيمة الوسطى ${median}.`,
      );
    },
  },
  {
    id: 'stat-median-even',
    topic: 'stats',
    build(rng, difficulty) {
      const values = new Set<number>();
      while (values.size < 4) values.add(rng.int(2, tier(difficulty) === 0 ? 20 : 50));
      const list = [...values];
      const sorted = [...list].sort((a, b) => a - b);
      const median = ((sorted[1] as number) + (sorted[2] as number)) / 2;
      return inputQ(
        `ما وسيط القيم: ${list.join('، ')}؟`,
        decimal(median),
        `نرتّب القيم: ${sorted.join('، ')}. الوسيط هو متوسط القيمتين الوسطيتين: (${sorted[1]} + ${sorted[2]}) ÷ 2 = ${decimal(median)}.`,
      );
    },
  },
  {
    id: 'stat-mode',
    topic: 'stats',
    build(rng, difficulty) {
      const mode = rng.int(3, tier(difficulty) === 0 ? 15 : 35);
      const others = new Set<number>();
      while (others.size < 3) {
        const value = rng.int(1, tier(difficulty) === 0 ? 20 : 45);
        if (value !== mode) others.add(value);
      }
      const values = rng.shuffle([mode, mode, mode, ...others]);
      return inputQ(
        `ما منوال القيم: ${values.join('، ')}؟`,
        mode,
        `المنوال هو القيمة الأكثر تكرارًا. تظهر القيمة ${mode} ثلاث مرات، وهي الأكثر، إذن المنوال ${mode}.`,
      );
    },
  },
  {
    id: 'stat-range',
    topic: 'stats',
    build(rng, difficulty) {
      const values = new Set<number>();
      const max = tier(difficulty) === 0 ? 30 : 80;
      while (values.size < 5) values.add(rng.int(3, max));
      const list = [...values];
      const sorted = [...list].sort((a, b) => a - b);
      const range = (sorted[4] as number) - (sorted[0] as number);
      return inputQ(
        `ما مدى القيم: ${list.join('، ')}؟`,
        range,
        `المدى = أكبر قيمة − أصغر قيمة = ${sorted[4]} − ${sorted[0]} = ${range}.`,
      );
    },
  },
  {
    id: 'stat-probability',
    topic: 'stats',
    build(rng, difficulty) {
      const red = rng.int(2, tier(difficulty) === 0 ? 7 : 12);
      const blue = rng.int(2, tier(difficulty) === 0 ? 7 : 12);
      const green = rng.chance(0.5) ? rng.int(1, 5) : 0;
      const total = red + blue + green;
      return inputQ(
        `كيس يحتوي ${red} كرات حمراء و${blue} كرات زرقاء${green ? ` و${green} كرات خضراء` : ''}. ما احتمال سحب كرة حمراء؟`,
        formatFraction(red, total),
        `عدد النواتج المواتية ${red}، وعدد النواتج الكلي ${total}، إذن الاحتمال ${formatFraction(red, total)}.`,
      );
    },
  },
  {
    id: 'stat-probability-complement',
    topic: 'stats',
    build(rng, difficulty) {
      const red = rng.int(2, tier(difficulty) === 0 ? 7 : 12);
      const blue = rng.int(2, tier(difficulty) === 0 ? 7 : 12);
      const total = red + blue;
      return inputQ(
        `كيس يحتوي ${red} كرات حمراء و${blue} كرات زرقاء. ما احتمال ألا تكون الكرة المسحوبة حمراء؟`,
        formatFraction(blue, total),
        `النواتج غير الحمراء ${blue} من أصل ${total}، إذن الاحتمال ${formatFraction(blue, total)}.`,
      );
    },
  },
  {
    id: 'stat-mean-word',
    topic: 'stats',
    build(rng, difficulty) {
      const mean = rng.int(10, tier(difficulty) === 0 ? 30 : 60);
      const offsets = tier(difficulty) === 0 ? [-4, 0, 4] : [-6, -2, 2, 6];
      const scores = rng.shuffle(offsets.map((offset) => mean + offset));
      return inputQ(
        `حصل لاعب على الدرجات: ${scores.join('، ')}. ما معدله؟`,
        mean,
        `المجموع ${scores.reduce((sum, value) => sum + value, 0)}، وعدد الدرجات ${scores.length}، فالمعدل ${mean}.`,
      );
    },
  },
];

/* ------------------------------------------------------------------ */
/* Level assembly                                                      */
/* ------------------------------------------------------------------ */

function retopic(templates: Template[], topic: TopicId): Template[] {
  return templates.map((template) => ({ ...template, topic }));
}

const coordinateTemplates: Template[] = [
  {
    id: 'coord-read-x',
    topic: 'coordinates',
    build(rng, difficulty) {
      const x = rng.int(1, tier(difficulty) === 0 ? 8 : 18);
      const y = rng.int(1, tier(difficulty) === 0 ? 8 : 18);
      return inputQ(`النقطة (${x}، ${y})؛ ما الإحداثي السيني؟`, x, `الإحداثي السيني هو العدد الأول في الزوج المرتب، إذن x = ${x}.`);
    },
  },
  {
    id: 'coord-read-y',
    topic: 'coordinates',
    build(rng, difficulty) {
      const x = rng.int(1, tier(difficulty) === 0 ? 8 : 18);
      const y = rng.int(1, tier(difficulty) === 0 ? 8 : 18);
      return inputQ(`النقطة (${x}، ${y})؛ ما الإحداثي الصادي؟`, y, `الإحداثي الصادي هو العدد الثاني في الزوج المرتب، إذن y = ${y}.`);
    },
  },
  {
    id: 'coord-quadrant',
    topic: 'coordinates',
    build(rng) {
      const quadrant = rng.int(1, 4);
      const xSign = quadrant === 1 || quadrant === 4 ? 1 : -1;
      const ySign = quadrant === 1 || quadrant === 2 ? 1 : -1;
      const x = rng.int(1, 9) * xSign;
      const y = rng.int(1, 9) * ySign;
      const answer = `الربع ${['الأول', 'الثاني', 'الثالث', 'الرابع'][quadrant - 1]}`;
      return choiceQ(rng, `في أي ربع تقع النقطة (${x}، ${y})؟`, answer, ['الربع الأول', 'الربع الثاني', 'الربع الثالث', 'الربع الرابع'], `إشارتا الإحداثيين (${x}، ${y}) تحددان موقع النقطة في ${answer}.`);
    },
  },
  {
    id: 'coord-horizontal-distance',
    topic: 'coordinates',
    build(rng, difficulty) {
      const x1 = rng.int(1, 10);
      const distance = rng.int(1, tier(difficulty) === 0 ? 6 : 15);
      return inputQ(`النقطتان (${x1}، 4) و(${x1 + distance}، 4) على خط أفقي. ما المسافة بينهما؟`, distance, `الإحداثي الصادي متساوٍ؛ المسافة الأفقية = ${x1 + distance} − ${x1} = ${distance}.`);
    },
  },
  {
    id: 'coord-rectangle-missing-point',
    topic: 'coordinates',
    build(rng, difficulty) {
      const x = rng.int(1, tier(difficulty) === 0 ? 8 : 16);
      // Keep the vertical side non-zero; y = 1 would collapse this rectangle.
      const y = rng.int(2, tier(difficulty) === 0 ? 8 : 16);
      const width = rng.int(1, 7);
      return inputQ(`رؤوس مستطيل هي (2، 1)، (${2 + width}، 1)، و(2، ${y}). ما الإحداثي السيني للرأس الرابع؟`, 2 + width, `في المستطيل تتساوى الإحداثيات السينية للرأسين على الضلع العمودي؛ الإحداثي المطلوب هو ${2 + width}.`);
    },
  },
];

const angleCurriculumTemplates: Template[] = [
  ...retopic(geometryTemplates.filter((template) => ['geo-complement', 'geo-supplement', 'geo-triangle-angle'].includes(template.id)), 'angles'),
  {
    id: 'angle-adjacent-linear',
    topic: 'angles',
    build(rng, difficulty) {
      const angle = rng.int(25, tier(difficulty) === 0 ? 70 : 145);
      return inputQ(`زاويتان متجاورتان على خط مستقيم. قياس إحداهما ${angle}°. ما قياس الأخرى؟`, 180 - angle, `مجموع الزاويتين على خط مستقيم 180°؛ إذن 180° − ${angle}° = ${180 - angle}°.`);
    },
  },
  {
    id: 'angle-vertical',
    topic: 'angles',
    build(rng, difficulty) {
      const angle = rng.int(20, tier(difficulty) === 0 ? 80 : 160);
      return inputQ(`زاويتان متقابلتان بالرأس، قياس إحداهما ${angle}°. ما قياس الأخرى؟`, angle, `الزاويتان المتقابلتان بالرأس متساويتان؛ القياس ${angle}°.`);
    },
  },
  {
    id: 'angle-bisector',
    topic: 'angles',
    build(rng, difficulty) {
      const half = rng.int(15, tier(difficulty) === 0 ? 45 : 80);
      return inputQ(`منصف زاوية قسّمها إلى زاويتين متساويتين، قياس كل منهما ${half}°. ما قياس الزاوية الأصلية؟`, 2 * half, `المنصف يقسم الزاوية إلى جزأين متساويين؛ قياس الزاوية الأصلية ${half}° + ${half}° = ${2 * half}°.`);
    },
  },
];

const transformationTemplates: Template[] = [
  {
    id: 'transform-reflect-x',
    topic: 'transformations',
    build(rng) {
      const x = rng.int(1, 9);
      const y = rng.int(1, 9);
      return choiceQ(rng, `انعكست النقطة (${x}، ${y}) حول المحور السيني. ما صورتها؟`, `(${x}، −${y})`, [`(−${x}، ${y})`, `(${x}، ${y})`, `(−${x}، −${y})`], `الانعكاس حول المحور السيني يغيّر إشارة الإحداثي الصادي فقط: (${x}، −${y}).`);
    },
  },
  {
    id: 'transform-reflect-y',
    topic: 'transformations',
    build(rng) {
      const x = rng.int(1, 9);
      const y = rng.int(1, 9);
      return choiceQ(rng, `انعكست النقطة (${x}، ${y}) حول المحور الصادي. ما صورتها؟`, `(−${x}، ${y})`, [`(${x}، −${y})`, `(${x}، ${y})`, `(−${x}، −${y})`], `الانعكاس حول المحور الصادي يغيّر إشارة الإحداثي السيني فقط: (−${x}، ${y}).`);
    },
  },
  {
    id: 'transform-translate',
    topic: 'transformations',
    build(rng, difficulty) {
      const x = rng.int(1, 8);
      const y = rng.int(1, 8);
      const dx = rng.int(1, tier(difficulty) === 0 ? 4 : 8);
      const dy = rng.int(1, tier(difficulty) === 0 ? 4 : 8);
      return inputQ(`أزيحت النقطة (${x}، ${y}) بمقدار ${dx} وحدات يمينًا و${dy} وحدات إلى الأعلى. ما إحداثيا صورتها؟`, `${x + dx}، ${y + dy}`, `نضيف ${dx} إلى x ونضيف ${dy} إلى y؛ الصورة (${x + dx}، ${y + dy}).`);
    },
  },
  {
    id: 'transform-rotate-origin',
    topic: 'transformations',
    build(rng) {
      const x = rng.int(1, 9);
      const y = rng.int(1, 9);
      return choiceQ(rng, `دُوّرت النقطة (${x}، ${y}) نصف دورة حول نقطة الأصل. ما صورتها؟`, `(−${x}، −${y})`, [`(${y}، ${x})`, `(−${x}، ${y})`, `(${x}، −${y})`], `الدوران نصف دورة حول نقطة الأصل يغيّر إشارتي الإحداثيين: (−${x}، −${y}).`);
    },
  },
  {
    id: 'transform-congruent',
    topic: 'transformations',
    build(rng) {
      const side = rng.int(3, 12);
      return choiceQ(rng, `نُقل مربع طول ضلعه ${side} سم دون تغيير حجمه أو شكله. ما طول ضلع صورته؟`, `${side} سم`, [`${side + 1} سم`, `${side * 2} سم`, `${side - 1} سم`], `التحويل يحافظ على الأطوال؛ طول ضلع الصورة ${side} سم.`);
    },
  },
];

const powerCurriculumTemplates: Template[] = [
  {
    id: 'power-evaluate',
    topic: 'powers',
    build(rng, difficulty) {
      const base = rng.int(2, tier(difficulty) === 0 ? 6 : 9);
      const exponent = rng.int(2, 4);
      return inputQ(`احسب ${base}^${exponent}.`, base ** exponent, `${base}^${exponent} تعني ضرب ${base} في نفسه ${exponent} مرات؛ الناتج ${base ** exponent}.`);
    },
  },
  {
    id: 'power-square',
    topic: 'powers',
    build(rng) {
      const base = rng.int(2, 15);
      return inputQ(`ما مربع العدد ${base}؟`, base * base, `${base}^2 = ${base} × ${base} = ${base * base}.`);
    },
  },
  {
    id: 'power-root',
    topic: 'powers',
    build(rng, difficulty) {
      const root = rng.int(2, tier(difficulty) === 0 ? 10 : 18);
      return inputQ(`ما الجذر التربيعي الموجب للعدد ${root * root}؟`, root, `لأن ${root} × ${root} = ${root * root}، فالجذر التربيعي الموجب هو ${root}.`);
    },
  },
  {
    id: 'power-match',
    topic: 'powers',
    build(rng) {
      const base = rng.int(2, 8);
      const exponent = rng.int(2, 4);
      return choiceQ(rng, `أي تعبير يساوي ${base}^${exponent}؟`, Array(exponent).fill(String(base)).join(' × '), [`${base} + ${exponent}`, `${base} × ${exponent}`, `${base}^${exponent + 1}`], `الأس ${exponent} يعني تكرار العامل ${base} عدد ${exponent} مرات.`);
    },
  },
  {
    id: 'power-square-root',
    topic: 'powers',
    build(rng) {
      const a = rng.int(2, 12);
      const b = rng.int(2, 12);
      return inputQ(`احسب ${a}^2 + √${b * b}.`, a * a + b, `${a}^2 = ${a * a} و√${b * b} = ${b}؛ المجموع ${a * a + b}.`);
    },
  },
];

const solidCurriculumTemplates: Template[] = [
  {
    id: 'solid-cuboid-volume',
    topic: 'solids',
    build(rng, difficulty) {
      const a = rng.int(2, 8);
      const b = rng.int(2, 8);
      const c = rng.int(2, tier(difficulty) === 0 ? 8 : 12);
      return inputQ(`متوازي مستطيلات أبعاده ${a} سم و${b} سم و${c} سم. ما حجمه بالسنتيمتر المكعب؟`, a * b * c, `الحجم = الطول × العرض × الارتفاع = ${a} × ${b} × ${c} = ${a * b * c} سم³.`);
    },
  },
  {
    id: 'solid-cube-volume',
    topic: 'solids',
    build(rng, difficulty) {
      const side = rng.int(2, tier(difficulty) === 0 ? 6 : 10);
      return inputQ(`مكعب طول حرفه ${side} سم. ما حجمه؟`, side ** 3, `حجم المكعب = ${side}^3 = ${side ** 3} سم³.`);
    },
  },
  {
    id: 'solid-cube-surface',
    topic: 'solids',
    build(rng, difficulty) {
      const side = rng.int(2, tier(difficulty) === 0 ? 6 : 10);
      return inputQ(`مكعب طول حرفه ${side} سم. ما مساحة سطحه؟`, 6 * side * side, `للمكعب 6 أوجه متساوية؛ مساحة السطح = 6 × ${side}² = ${6 * side * side} سم².`);
    },
  },
  {
    id: 'solid-cuboid-surface',
    topic: 'solids',
    build(rng) {
      const a = rng.int(2, 8);
      const b = rng.int(2, 8);
      const c = rng.int(2, 8);
      const area = 2 * (a * b + a * c + b * c);
      return inputQ(`صندوق أبعاده ${a} سم و${b} سم و${c} سم. ما مساحة سطحه؟`, area, `مساحة السطح = 2(${a}×${b} + ${a}×${c} + ${b}×${c}) = ${area} سم².`);
    },
  },
  {
    id: 'solid-prism-faces',
    topic: 'solids',
    build(rng) {
      const prism = rng.chance(0.5);
      const faces = prism ? 5 : 6;
      const name = prism ? 'منشور ثلاثي' : 'متوازي مستطيلات';
      return choiceQ(rng, `كم وجهًا لـ${name}؟`, String(faces), [String(faces + 1), String(faces + 2), String(faces + 3)], `${name} له ${faces} أوجه.`);
    },
  },
  {
    id: 'solid-triangular-prism-volume',
    topic: 'solids',
    build(rng) {
      const base = rng.int(2, 8) * 2;
      const height = rng.int(2, 9);
      const length = rng.int(2, 8);
      const volume = (base * height * length) / 2;
      return inputQ(`منشور ثلاثي مساحة قاعدته المثلثة ${base * height / 2} سم² وطوله ${length} سم. ما حجمه؟`, volume, `حجم المنشور = مساحة القاعدة × الطول = ${base * height / 2} × ${length} = ${volume} سم³.`);
    },
  },
];

const dataCurriculumTemplates: Template[] = [
  {
    id: 'data-frequency',
    topic: 'data',
    build(rng) {
      const target = rng.int(1, 6);
      const count = rng.int(2, 8);
      const values = [...Array(count).fill(target), ...Array(rng.int(3, 7)).fill(99)].sort(() => rng.chance(0.5) ? -1 : 1);
      return inputQ(`في البيانات ${values.join('، ')}، ما تكرار القيمة ${target}؟`, count, `تظهر القيمة ${target} عدد ${count} مرات، وهذا هو تكرارها.`);
    },
  },
  {
    id: 'data-total-frequency',
    topic: 'data',
    build(rng) {
      const counts = [rng.int(1, 6), rng.int(1, 6), rng.int(1, 6)];
      return inputQ(`جدول تكرار فيه الفئات A وB وC بتكرارات ${counts.join('، ')}. ما مجموع المشاهدات؟`, counts.reduce((sum, value) => sum + value, 0), `مجموع المشاهدات هو مجموع التكرارات: ${counts.join(' + ')} = ${counts.reduce((sum, value) => sum + value, 0)}.`);
    },
  },
  {
    id: 'data-missing-frequency',
    topic: 'data',
    build(rng) {
      const total = rng.int(12, 30);
      const a = rng.int(2, total - 5);
      const b = rng.int(2, total - a - 1);
      return inputQ(`مجموع المشاهدات ${total}. تكرارا الفئتين A وB هما ${a} و${b}. ما تكرار الفئة C؟`, total - a - b, `${total} − ${a} − ${b} = ${total - a - b}.`);
    },
  },
  {
    id: 'data-point-graph',
    topic: 'data',
    build(rng) {
      const x = rng.int(1, 6);
      const freq = rng.int(2, 9);
      return inputQ(`في رسم بالنقاط، ظهرت ${freq} نقاط فوق القيمة ${x}. ما تكرار القيمة ${x}؟`, freq, `عدد النقاط فوق ${x} هو ${freq}، إذن التكرار ${freq}.`);
    },
  },
  {
    id: 'data-compare-frequency',
    topic: 'data',
    build(rng) {
      const a = rng.int(2, 9);
      const b = rng.int(2, 9);
      const answer = a > b ? 'A' : a < b ? 'B' : 'متساويان';
      return choiceQ(rng, `تكرار A هو ${a} وتكرار B هو ${b}. أيهما أكبر؟`, answer, ['A', 'B', 'متساويان'], `نقارن التكرارين ${a} و${b}؛ الأكبر هو ${answer}.`);
    },
  },
];

const probabilityCurriculumTemplates: Template[] = [
  {
    id: 'prob-relative-frequency',
    topic: 'probability',
    build(rng) {
      const total = rng.int(3, 12) * 5;
      const favorable = rng.int(1, Math.floor(total / 5)) * 5;
      return inputQ(`حدث ${favorable} مرات من أصل ${total} تجربة. ما التكرار النسبي؟`, formatFraction(favorable, total), `التكرار النسبي = عدد مرات الحدث ÷ عدد التجارب = ${favorable}/${total} = ${formatFraction(favorable, total)}.`);
    },
  },
  {
    id: 'prob-relative-percent',
    topic: 'probability',
    build(rng) {
      const percent = rng.int(1, 9) * 10;
      const total = 100;
      return inputQ(`ظهر الحدث ${percent} مرة من أصل ${total} تجربة. ما التكرار النسبي المئوي؟`, `${percent}%`, `${percent} من أصل 100 تساوي ${percent}%.`);
    },
  },
  {
    id: 'prob-from-frequency',
    topic: 'probability',
    build(rng, difficulty) {
      const total = rng.int(2, tier(difficulty) === 0 ? 6 : 12) * 4;
      const occurrences = rng.int(1, Math.floor(total / 4));
      return inputQ(`في ${total} تجربة، وقع الحدث ${occurrences} مرات. قدّر احتمال وقوعه من التكرار النسبي.`, formatFraction(occurrences, total), `التقدير = التكرار النسبي = ${occurrences}/${total} = ${formatFraction(occurrences, total)}.`);
    },
  },
  {
    id: 'prob-count-from-percent',
    topic: 'probability',
    build(rng) {
      const percent = rng.int(1, 9) * 10;
      const total = rng.int(2, 9) * 10;
      return inputQ(`التكرار النسبي لحدث ${percent}%. في ${total} مشاهدة، كم مرة نتوقع حدوثه؟`, (percent * total) / 100, `${percent}% × ${total} = ${(percent * total) / 100} مرات.`);
    },
  },
  {
    id: 'prob-compare',
    topic: 'probability',
    build(rng) {
      const total = rng.int(2, 8) * 10;
      const a = rng.int(1, 8) * 5;
      const b = rng.int(1, 8) * 5;
      return choiceQ(rng, `التكرار النسبي للحدث A هو ${a}% وللحدث B هو ${b}%. أي حدث أكثر تكرارًا؟`, a > b ? 'A' : a < b ? 'B' : 'متساويان', ['A', 'B', 'متساويان'], `نقارن النسبتين ${a}% و${b}%.`);
    },
  },
];

const pythagoreanTemplates: Template[] = [
  {
    id: 'pythagorean-hypotenuse',
    topic: 'pythagorean',
    build(rng) {
      const triples = [[3, 4, 5], [5, 12, 13], [6, 8, 10], [8, 15, 17]] as const;
      const triple = triples[rng.int(0, triples.length - 1)]!;
      const scale = rng.int(1, 3);
      const [a, b, c] = triple.map((value) => value * scale);
      return inputQ(`مثلث قائم ضلعاه القائمان ${a} سم و${b} سم. ما طول الوتر؟`, c, `حسب فيثاغورس: الوتر² = ${a}² + ${b}² = ${c * c}، فالوتر ${c} سم.`);
    },
  },
  {
    id: 'pythagorean-leg',
    topic: 'pythagorean',
    build(rng) {
      const triples = [[3, 4, 5], [5, 12, 13], [6, 8, 10], [8, 15, 17]] as const;
      const triple = triples[rng.int(0, triples.length - 1)]!;
      const scale = rng.int(1, 3);
      const [a, b, c] = triple.map((value) => value * scale);
      return inputQ(`مثلث قائم وتره ${c} سم وأحد ضلعيه القائمين ${a} سم. ما طول الضلع القائم الآخر؟`, b, `الضلع المجهول² = ${c}² − ${a}² = ${b * b}، وطوله ${b} سم.`);
    },
  },
  {
    id: 'pythagorean-multiple',
    topic: 'pythagorean',
    build(rng) {
      const scale = rng.int(1, 4);
      return inputQ(`وتر مثلث قائم طوله 5 وحدات، وضلع قائم طوله 3 وحدات. ضُربت جميع الأطوال في ${scale}. ما طول الوتر الجديد؟`, 5 * scale, `الوتر الجديد = 5 × ${scale} = ${5 * scale} وحدات.`);
    },
  },
  {
    id: 'pythagorean-square-sum',
    topic: 'pythagorean',
    build(rng) {
      const a = rng.int(2, 10);
      const b = rng.int(2, 10);
      return inputQ(`في مثلث قائم، a = ${a} وb = ${b}. ما قيمة a² + b²؟`, a * a + b * b, `${a}² + ${b}² = ${a * a} + ${b * b} = ${a * a + b * b}.`);
    },
  },
  {
    id: 'pythagorean-check',
    topic: 'pythagorean',
    build(rng) {
      const isRight = rng.chance(0.5);
      const sides = isRight ? [3, 4, 5] : [3, 4, 6];
      return choiceQ(rng, `هل أطوال ${sides.join('، ')} يمكن أن تكون أضلاع مثلث قائم؟`, isRight ? 'نعم' : 'لا', ['نعم', 'لا'], isRight ? '3² + 4² = 5²، إذن نعم.' : '3² + 4² = 25 وليس 6²؛ إذن لا.');
    },
  },
];

const officialAlgebra = retopic(algebraTemplates, 'algebra');
const officialEquations = retopic(equationTemplates.filter((template) => template.id !== 'eq-fraction'), 'equations');
const officialGeometry = retopic(geometryTemplates.filter((template) => ['geo-rect-area', 'geo-rect-perimeter', 'geo-triangle-area', 'geo-parallelogram', 'geo-trapezoid'].includes(template.id)), 'geometry');
const officialNegatives = retopic(negativeTemplates, 'negatives');
const officialData = dataCurriculumTemplates;
const officialProbability = probabilityCurriculumTemplates;
const integratedTemplates = [
  ...coordinateTemplates,
  ...angleCurriculumTemplates,
  ...officialNegatives,
  ...powerCurriculumTemplates,
  ...officialAlgebra,
  ...officialGeometry,
  ...solidCurriculumTemplates,
  ...officialData,
  ...officialProbability,
  ...officialEquations,
  ...transformationTemplates,
  ...pythagoreanTemplates,
];

const CORE_TEMPLATES: Record<Exclude<TopicId, 'mixed'>, Template[]> = {
  coordinates: coordinateTemplates,
  angles: angleCurriculumTemplates,
  transformations: transformationTemplates,
  powers: powerCurriculumTemplates,
  solids: solidCurriculumTemplates,
  data: officialData,
  probability: officialProbability,
  pythagorean: pythagoreanTemplates,
  integrated: integratedTemplates,
  integers: integerTemplates,
  fractions: fractionTemplates,
  negatives: officialNegatives,
  algebra: officialAlgebra,
  percent: percentTemplates,
  geometry: officialGeometry,
  equations: officialEquations,
  stats: statsTemplates,
};

export const TEMPLATES: Record<TopicId, Template[]> = {
  ...CORE_TEMPLATES,
  mixed: integratedTemplates,
};

export function buildLevelQuestions(level: LevelDef, seed: number): GeneratedQuestion[] {
  const pool = TEMPLATES[level.topic];
  if (pool.length < level.questionCount) {
    throw new Error(`Not enough question templates for ${level.topic}`);
  }

  const rng = createRng(seed);
  const chosen = rng.shuffle(pool).slice(0, level.questionCount);

  return chosen.map((template, position) => {
    const core = template.build(rng, level.difficulty);
    return {
      key: `q${position + 1}`,
      index: position + 1,
      total: level.questionCount,
      prompt: core.prompt,
      kind: core.kind,
      options: core.options,
      answer: core.answer,
      explanation: core.explanation,
      points: POINTS_BY_DIFFICULTY[level.difficulty],
      topic: template.topic,
      difficulty: level.difficulty,
    };
  });
}

/** Mixed-topic questions for live 1v1 matches: no level unlock, medium/hard difficulty. */
export function buildMatchQuestions(seed: number, count = 5): GeneratedQuestion[] {
  const pool = TEMPLATES.mixed;
  if (pool.length < count) {
    throw new Error('Not enough mixed question templates for a match');
  }
  const rng = createRng(seed);
  const chosen = rng.shuffle(pool).slice(0, count);

  return chosen.map((template, position) => {
    const difficulty: Difficulty = position % 2 === 0 ? 'medium' : 'hard';
    const core = template.build(rng, difficulty);
    return {
      key: `q${position + 1}`,
      index: position + 1,
      total: count,
      prompt: core.prompt,
      kind: core.kind,
      options: core.options,
      answer: core.answer,
      explanation: core.explanation,
      points: POINTS_BY_DIFFICULTY[difficulty],
      topic: template.topic,
      difficulty,
    };
  });
}

export function createSeed(): number {
  return crypto.getRandomValues(new Uint32Array(1))[0] as number;
}
