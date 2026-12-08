import type { PublicUser } from './types';

export type TopicId =
  | 'coordinates'
  | 'angles'
  | 'transformations'
  | 'powers'
  | 'solids'
  | 'data'
  | 'probability'
  | 'pythagorean'
  | 'integrated'
  | 'integers'
  | 'fractions'
  | 'negatives'
  | 'algebra'
  | 'percent'
  | 'geometry'
  | 'equations'
  | 'stats'
  | 'mixed';

export type Difficulty = 'easy' | 'medium' | 'hard';

export interface LevelDef {
  id: string;
  index: number;
  name: string;
  blurb: string;
  topic: TopicId;
  difficulty: Difficulty;
  capstone: boolean;
  questionCount: number;
}

export interface WorldDef {
  id: string;
  index: number;
  numeral: string;
  name: string;
  summary: string;
  topic: TopicId;
  period: string;
  planHours: number;
  accent: string;
  levels: LevelDef[];
}

export const TOPIC_LABELS: Record<TopicId, string> = {
  coordinates: 'نظام الإحداثيات',
  angles: 'الزوايا',
  transformations: 'الأشكال المتطابقة والتحويلات',
  powers: 'القوى والجذور',
  solids: 'المجسمات والقياس',
  data: 'جمع البيانات وتمثيلها',
  probability: 'التكرار النسبي والاحتمال',
  pythagorean: 'مبرهنة فيثاغورس',
  integrated: 'تطبيقات ومراجعة متكاملة',
  integers: 'العمليات والأولويات',
  fractions: 'الكسور والأعداد الكسرية',
  negatives: 'الأعداد الموجهة',
  algebra: 'التعابير والتعويض',
  percent: 'النسب والتغير',
  geometry: 'الزوايا والأشكال والمساحة',
  equations: 'حل المعادلات',
  stats: 'البيانات والاحتمالات',
  mixed: 'تحديات مركّبة',
};

interface WorldSeed {
  id: string;
  numeral: string;
  name: string;
  summary: string;
  topic: TopicId;
  period: string;
  planHours: number;
  accent: string;
  levels: Array<{ name: string; blurb: string; topic: TopicId }>;
}

const WORLD_SEEDS: WorldSeed[] = [
  {
    id: 'w1',
    numeral: 'I',
    name: 'الإحداثيات والأعداد السالبة',
    summary: 'نظام الإحداثيات في الربع الأول ومقدمة الأعداد السالبة',
    topic: 'coordinates',
    period: 'سبتمبر',
    planHours: 10,
    accent: '#f0c15c',
    levels: [
      { name: 'نظام الإحداثيات في الربع الأول', blurb: 'قراءة النقاط وتمثيلها على المحورين', topic: 'coordinates' },
      { name: 'التعرّف إلى الأعداد السالبة', blurb: 'تمثيل الأعداد السالبة ومقارنتها بالصفر', topic: 'negatives' },
      { name: 'مقارنة الأعداد السالبة', blurb: 'مقارنة الأعداد السالبة بالصفر وعلى خط الأعداد', topic: 'negatives' },
      { name: 'الأعداد السالبة والأعداد المتعاكسة', blurb: 'التعرّف إلى الأعداد السالبة وتمثيلها', topic: 'negatives' },
      { name: 'تطبيقات الإحداثيات والأعداد السالبة', blurb: 'قراءة النقاط وتمثيل الأعداد السالبة', topic: 'coordinates' },
      { name: 'مراجعة الإحداثيات والأعداد السالبة', blurb: 'تدريب متكامل على موضوعات سبتمبر', topic: 'integrated' },
    ],
  },
  {
    id: 'w2',
    numeral: 'II',
    name: 'الأعداد الموجّهة والزوايا',
    summary: 'توسيع الأعداد الموجّهة ونظام الإحداثيات',
    topic: 'negatives',
    period: 'أكتوبر',
    planHours: 20,
    accent: '#86efac',
    levels: [
      { name: 'الأعداد المتعاكسة', blurb: 'تحديد العدد ومعكوسه على خط الأعداد', topic: 'negatives' },
      { name: 'جمع الأعداد الموجّهة', blurb: 'جمع أعداد موجبة وسالبة في سياقات', topic: 'negatives' },
      { name: 'طرح الأعداد الموجّهة', blurb: 'طرح أعداد موجّهة وتمثيل التغيّر', topic: 'negatives' },
      { name: 'توسيع نظام الإحداثيات', blurb: 'قراءة النقاط ذات الإحداثيات السالبة', topic: 'coordinates' },
      { name: 'ترميز الزوايا ومقارنتها', blurb: 'تسمية الزوايا ومقارنة قياساتها', topic: 'angles' },
      { name: 'الزاويتان المتتامتان والمتكاملتان', blurb: 'استخدام مجموع قياسي الزاويتين', topic: 'angles' },
    ],
  },
  {
    id: 'w3',
    numeral: 'III',
    name: 'الإحداثيات والأشكال المتطابقة',
    summary: 'العمليات على الأعداد الموجّهة، المثلثات، والتطابق',
    topic: 'transformations',
    period: 'نوفمبر',
    planHours: 22,
    accent: '#93c5fd',
    levels: [
      { name: 'تمديد نظام الإحداثيات', blurb: 'تحديد مواقع النقاط في مستويات الإحداثيات', topic: 'coordinates' },
      { name: 'ضرب الأعداد الموجّهة', blurb: 'تحديد إشارة الناتج وحسابه', topic: 'negatives' },
      { name: 'قسمة الأعداد الموجّهة', blurb: 'تحديد إشارة ناتج القسمة وحسابه', topic: 'negatives' },
      { name: 'زوايا المثلثات', blurb: 'زوايا المثلثات المتساوية الأضلاع والمتساوية الساقين والقائمة', topic: 'angles' },
      { name: 'التطابق والتحويلات', blurb: 'الأشكال المتطابقة والتحويلات في المستوى', topic: 'transformations' },
      { name: 'تمهيد للمساحات والمجسمات', blurb: 'مقدمة لمساحات المضلعات والمكعب ومتوازي المستطيلات', topic: 'solids' },
    ],
  },
  {
    id: 'w4',
    numeral: 'IV',
    name: 'القوى والجذور والتعابير',
    summary: 'الأسس الطبيعية والجذور والمتغيرات والتعبيرات الجبرية',
    topic: 'powers',
    period: 'ديسمبر',
    planHours: 15,
    accent: '#c4b5fd',
    levels: [
      { name: 'القوى ذات الأس الطبيعي', blurb: 'كتابة القوة وحساب قيمتها', topic: 'powers' },
      { name: 'الجذر التربيعي الموجب', blurb: 'إيجاد الجذر التربيعي للأعداد المربعة', topic: 'powers' },
      { name: 'المتغير في التعبير', blurb: 'استخدام المتغير لتمثيل عدد مجهول', topic: 'algebra' },
      { name: 'قراءة التعبير الجبري', blurb: 'كتابة تعبير جبري من وصف لفظي', topic: 'algebra' },
      { name: 'التعويض في تعبير جبري', blurb: 'إيجاد قيمة تعبير عند إعطاء قيمة المتغير', topic: 'algebra' },
      { name: 'مساواة التعبيرات الجبرية', blurb: 'مقارنة تعبيرين جبريين في حالات مختلفة', topic: 'algebra' },
    ],
  },
  {
    id: 'w5',
    numeral: 'V',
    name: 'التعبيرات والمساحات والمجسمات',
    summary: 'التعبيرات الجبرية، مساحات المضلعات، والمكعب ومتوازي المستطيلات',
    topic: 'algebra',
    period: 'يناير',
    planHours: 21,
    accent: '#fca5a5',
    levels: [
      { name: 'التعبيرات الجبرية', blurb: 'قراءة وبناء تعبيرات جبرية', topic: 'algebra' },
      { name: 'الحدود المتشابهة', blurb: 'جمع الحدود المتشابهة وطرحها', topic: 'algebra' },
      { name: 'قانون التوزيع', blurb: 'استخدام خاصية التوزيع في التعبيرات', topic: 'algebra' },
      { name: 'مساحات المضلعات', blurb: 'حساب مساحة المثلثات ومتوازيات الأضلاع', topic: 'geometry' },
      { name: 'المكعب ومتوازي المستطيلات', blurb: 'التعرّف إلى أوجه المجسمات وشبكاتها', topic: 'solids' },
      { name: 'مساحة سطح المجسمات وحجمها', blurb: 'حساب مساحة السطح والحجم للمكعب والصندوق', topic: 'solids' },
    ],
  },
  {
    id: 'w6',
    numeral: 'VI',
    name: 'البيانات والتكرار النسبي',
    summary: 'جمع البيانات وتمثيلها، التعبيرات الجبرية، والتكرار النسبي والاحتمال',
    topic: 'data',
    period: 'فبراير',
    planHours: 20,
    accent: '#67e8f9',
    levels: [
      { name: 'جمع البيانات وتمثيلها', blurb: 'تنظيم البيانات وقراءتها وتمثيل تكراراتها', topic: 'data' },
      { name: 'التعبيرات والحدود المتشابهة', blurb: 'متابعة التعبيرات الجبرية وجمع الحدود المتشابهة', topic: 'algebra' },
      { name: 'التكرار النسبي', blurb: 'حساب التكرار النسبي دون استخدام النسب المئوية', topic: 'probability' },
      { name: 'قانون التوزيع', blurb: 'تطبيق قانون التوزيع في التعبيرات الجبرية', topic: 'algebra' },
      { name: 'التكرار النسبي المئوي', blurb: 'حساب التكرار النسبي مع النسب المئوية', topic: 'probability' },
      { name: 'الاحتمال والتكرار النسبي', blurb: 'استنتاج احتمال في سياق التكرار النسبي', topic: 'probability' },
    ],
  },
  {
    id: 'w7',
    numeral: 'VII',
    name: 'المعادلات ومبرهنة فيثاغورس',
    summary: 'التعبيرات الجبرية، المعادلات وحلولها، ومبرهنة فيثاغورس',
    topic: 'equations',
    period: 'مارس',
    planHours: 18,
    accent: '#fda4af',
    levels: [
      { name: 'استمرار التعبيرات الجبرية', blurb: 'تطبيق التعبيرات في مسائل متنوعة', topic: 'algebra' },
      { name: 'المعادلة وحلها', blurb: 'التعرّف إلى المعادلة والتحقق من حلها', topic: 'equations' },
      { name: 'حل معادلات من الدرجة الأولى', blurb: 'حل معادلات بخطوة أو أكثر', topic: 'equations' },
      { name: 'مسائل لفظية بالمعادلات', blurb: 'تمثيل موقف بمعادلة وحلها', topic: 'equations' },
      { name: 'مبرهنة فيثاغورس', blurb: 'إيجاد طول ضلع في مثلث قائم', topic: 'pythagorean' },
      { name: 'تطبيقات فيثاغورس', blurb: 'استخدام المبرهنة في مسائل هندسية', topic: 'pythagorean' },
    ],
  },
  {
    id: 'w8',
    numeral: 'VIII',
    name: 'التطبيقات والهندسة والمراجعة',
    summary: 'المعادلات في السياقات، الرسوم البيانية، المحيط والمنشور الثلاثي',
    topic: 'integrated',
    period: 'أبريل–يونيو',
    planHours: 31,
    accent: '#a5b4fc',
    levels: [
      { name: 'المعادلات في سياقات', blurb: 'حل مسائل لفظية باستخدام المعادلات', topic: 'equations' },
      { name: 'قراءة الرسم البياني بالنقاط', blurb: 'قراءة القيم والعلاقات من رسم بالنقاط', topic: 'data' },
      { name: 'حساب المحيط', blurb: 'حساب محيط أشكال متعددة', topic: 'geometry' },
      { name: 'مساحة الأشكال', blurb: 'تطبيق قوانين المساحة في مسائل', topic: 'geometry' },
      { name: 'المنشور الثلاثي', blurb: 'التعرّف إلى أوجه المنشور الثلاثي وحساب حجمه', topic: 'solids' },
      { name: 'مراجعة سنوية متكاملة', blurb: 'تطبيق موضوعات الصف السابع التي دُرست خلال العام', topic: 'integrated' },
    ],
  },
];

function difficultyFor(index: number): Difficulty {
  if (index <= 2) return 'easy';
  if (index <= 4) return 'medium';
  return 'hard';
}

export const WORLDS: WorldDef[] = WORLD_SEEDS.map((seed, worldIndex) => ({
  id: seed.id,
  index: worldIndex + 1,
  numeral: seed.numeral,
  name: seed.name,
  summary: seed.summary,
  topic: seed.topic,
  period: seed.period,
  planHours: seed.planHours,
  accent: seed.accent,
  levels: seed.levels.map((levelSeed, levelIndex) => ({
    id: `${seed.id}-l${levelIndex + 1}`,
    index: levelIndex + 1,
    name: levelSeed.name,
    blurb: levelSeed.blurb,
    topic: levelSeed.topic,
    difficulty: difficultyFor(levelIndex + 1),
    capstone: levelIndex === seed.levels.length - 1,
    questionCount: 5,
  })),
}));

const WORLD_BY_ID = new Map(WORLDS.map((world) => [world.id, world]));
const LEVEL_BY_ID = new Map(WORLDS.flatMap((world) => world.levels.map((level) => [level.id, level] as const)));
export const LEVEL_SEQUENCE: LevelDef[] = WORLDS.flatMap((world) => world.levels);

export const TOTAL_LEVELS = LEVEL_BY_ID.size;
export const MAX_STARS = TOTAL_LEVELS * 3;

export function levelPosition(levelId: string): number {
  return LEVEL_SEQUENCE.findIndex((level) => level.id === levelId);
}

export function nextLevel(levelId: string): LevelDef | null {
  const position = levelPosition(levelId);
  return position >= 0 ? (LEVEL_SEQUENCE[position + 1] ?? null) : null;
}

/** Stars for a completed attempt: 3 = perfect, 2 = strong, 1 = passed. */
export function starsFor(correct: number, total: number): number {
  if (total <= 0 || correct <= 0) return 0;
  if (correct >= total) return 3;
  if (correct >= Math.ceil(total * 0.8)) return 2;
  if (correct >= Math.ceil(total * 0.6)) return 1;
  return 0;
}

export function isLevelCleared(correct: number, total: number): boolean {
  return starsFor(correct, total) >= 1;
}

export function getWorld(id: string): WorldDef | undefined {
  return WORLD_BY_ID.get(id);
}

export function getLevel(id: string): LevelDef | undefined {
  return LEVEL_BY_ID.get(id);
}

export function worldOfLevel(level: LevelDef): WorldDef {
  const world = WORLD_BY_ID.get(level.id.split('-')[0] ?? '');
  if (!world) throw new Error(`Unknown world for level ${level.id}`);
  return world;
}

export interface LevelView {
  id: string;
  index: number;
  name: string;
  blurb: string;
  topic: TopicId;
  difficulty: Difficulty;
  capstone: boolean;
  questionCount: number;
  unlocked: boolean;
  cleared: boolean;
  stars: number;
  bestScore: number;
  bestAccuracy: number;
  attempts: number;
}

export interface WorldView {
  id: string;
  index: number;
  numeral: string;
  name: string;
  summary: string;
  topic: TopicId;
  period: string;
  planHours: number;
  accent: string;
  unlocked: boolean;
  cleared: boolean;
  stars: number;
  maxStars: number;
  levels: LevelView[];
}

export interface WorldsResponse {
  worlds: WorldView[];
  totalStars: number;
  maxStars: number;
  clearedLevels: number;
  totalLevels: number;
  currentLevelId: string | null;
}

export type QuestionKind = 'input' | 'choice';

export interface PublicQuestion {
  key: string;
  index: number;
  total: number;
  prompt: string;
  kind: QuestionKind;
  options: string[] | null;
  points: number;
  topic: TopicId;
  difficulty: Difficulty;
}

export interface AnsweredQuestion {
  key: string;
  answer: string;
  correct: boolean;
  correctAnswer: string;
  explanation: string;
  pointsEarned: number;
}

export interface AttemptLevelInfo {
  id: string;
  name: string;
  worldId: string;
  worldName: string;
  worldNumeral: string;
  accent: string;
  capstone: boolean;
  questionCount: number;
}

export interface AttemptView {
  id: string;
  level: AttemptLevelInfo;
  status: 'active' | 'completed';
  questions: PublicQuestion[];
  answered: AnsweredQuestion[];
  score: number;
  correctCount: number;
  startedAt: string;
}

export interface StartAttemptResponse {
  attempt: AttemptView;
}

export interface AnswerResponse {
  result: AnsweredQuestion;
  score: number;
  correctCount: number;
  answeredCount: number;
  total: number;
}

export interface FinishResult {
  attemptId: string;
  levelId: string;
  levelName: string;
  worldId: string;
  worldName: string;
  capstone: boolean;
  total: number;
  correct: number;
  accuracy: number;
  stars: number;
  score: number;
  bestScore: number;
  previousBest: number;
  isNewBest: boolean;
  pointsAwarded: number;
  xpAwarded: number;
  firstClear: boolean;
  capstoneBonus: boolean;
  unlockedNextLevelId: string | null;
  unlockedNextWorldId: string | null;
  user: PublicUser;
}
