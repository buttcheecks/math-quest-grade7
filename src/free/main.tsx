import { createRoot } from 'react-dom/client';
import { useEffect, useMemo, useState, type CSSProperties } from 'react';
import { WORLDS, LEVEL_SEQUENCE, TOPIC_LABELS, type LevelDef } from '../shared/game';
import { buildLevelQuestions, type GeneratedQuestion } from '../server/game/questions';
import { answersMatch } from '../server/game/answers';
import { gameCopy, mathCopy } from '../client/i18n';
import { isolateMath } from '../client/bidi';

type Language = 'ar' | 'en';
type View = 'home' | 'worlds' | 'levels' | 'play' | 'result';
type LocalProgress = {
  points: number;
  answered: number;
  correct: number;
  cleared: Record<string, { stars: number; bestScore: number; attempts: number }>;
};
type RunResult = { correct: number; total: number; stars: number; points: number };

const PROGRESS_KEY = 'math-quest-free-progress-v1';
const LANGUAGE_KEY = 'math-quest-free-language-v1';
const EMPTY_PROGRESS: LocalProgress = { points: 0, answered: 0, correct: 0, cleared: {} };

const COPY = {
  ar: {
    title: 'ماث كويست',
    subtitle: 'تعلّم الرياضيات، خطوةً خطوة',
    free: 'مجاني • يعمل على هذا الجهاز',
    local: 'تقدّمك محفوظ على هذا الجهاز فقط. لا حسابات أو لعب جماعي في هذه النسخة.',
    start: 'تابع التعلّم',
    map: 'الفترات الدراسية',
    back: 'رجوع',
    levels: 'المستويات',
    points: 'النقاط',
    stars: 'النجوم',
    completed: 'المستويات المكتملة',
    startLevel: 'ابدأ المستوى',
    locked: 'أكمل المستوى السابق لفتحه',
    question: 'السؤال',
    submit: 'تحقّق من الإجابة',
    next: 'السؤال التالي',
    answer: 'اكتب إجابتك',
    correct: 'إجابة صحيحة!',
    incorrect: 'ليست هذه الإجابة. حاول في المرة القادمة.',
    explanation: 'الشرح',
    result: 'نتيجة المستوى',
    review: 'أعد المحاولة',
    continue: 'العودة إلى المستويات',
    passed: 'أحسنت! فُتح المستوى التالي.',
    tryAgain: 'تحتاج إلى 60٪ على الأقل لاجتياز المستوى.',
    install: 'أضف ماث كويست إلى الشاشة الرئيسية من قائمة المتصفح.',
    reset: 'مسح التقدّم على هذا الجهاز',
    resetAsk: 'هل تريد مسح التقدّم المحفوظ على هذا الجهاز؟',
    score: 'الإجابات الصحيحة',
    save: 'تصدير نسخة احتياطية',
    total: 'من',
    period: 'الفترة',
    offline: 'بعد تحميل الصفحة مرة، يمكنك متابعة التعلّم دون اتصال.',
  },
  en: {
    title: 'Math Quest',
    subtitle: 'Learn math, one step at a time',
    free: 'Free • runs on this device',
    local: 'Your progress is saved only on this device. This version has no accounts or multiplayer.',
    start: 'Continue learning',
    map: 'Study periods',
    back: 'Back',
    levels: 'Levels',
    points: 'Points',
    stars: 'Stars',
    completed: 'Levels completed',
    startLevel: 'Start level',
    locked: 'Complete the previous level to unlock this one',
    question: 'Question',
    submit: 'Check answer',
    next: 'Next question',
    answer: 'Type your answer',
    correct: 'Correct!',
    incorrect: 'Not quite. You can try again.',
    explanation: 'Explanation',
    result: 'Level result',
    review: 'Try again',
    continue: 'Back to levels',
    passed: 'Great job! The next level is unlocked.',
    tryAgain: 'You need at least 60% to pass this level.',
    install: 'Install Math Quest from your browser menu or add it to your home screen.',
    reset: 'Clear progress on this device',
    resetAsk: 'Clear saved progress from this device?',
    score: 'Correct answers',
    save: 'Export backup',
    total: 'of',
    period: 'Period',
    offline: 'After the first page load, you can keep learning offline.',
  },
} as const;

function readProgress(): LocalProgress {
  try {
    const parsed = JSON.parse(localStorage.getItem(PROGRESS_KEY) ?? 'null') as Partial<LocalProgress> | null;
    if (!parsed || typeof parsed !== 'object') return EMPTY_PROGRESS;
    return {
      points: Number.isFinite(parsed.points) ? Number(parsed.points) : 0,
      answered: Number.isFinite(parsed.answered) ? Number(parsed.answered) : 0,
      correct: Number.isFinite(parsed.correct) ? Number(parsed.correct) : 0,
      cleared: parsed.cleared && typeof parsed.cleared === 'object' ? parsed.cleared : {},
    };
  } catch {
    return EMPTY_PROGRESS;
  }
}

function randomSeed(): number {
  const values = new Uint32Array(1);
  crypto.getRandomValues(values);
  return values[0] ?? Date.now();
}

function StaticApp() {
  const [language, setLanguage] = useState<Language>(() => localStorage.getItem(LANGUAGE_KEY) === 'en' ? 'en' : 'ar');
  const [progress, setProgress] = useState<LocalProgress>(readProgress);
  const [view, setView] = useState<View>('home');
  const [worldId, setWorldId] = useState<string>('w1');
  const [level, setLevel] = useState<LevelDef | null>(null);
  const [questions, setQuestions] = useState<GeneratedQuestion[]>([]);
  const [questionIndex, setQuestionIndex] = useState(0);
  const [input, setInput] = useState('');
  const [answered, setAnswered] = useState<boolean | null>(null);
  const [runCorrect, setRunCorrect] = useState(0);
  const [runPoints, setRunPoints] = useState(0);
  const [result, setResult] = useState<RunResult | null>(null);

  const t = COPY[language];
  const dir = language === 'ar' ? 'rtl' : 'ltr';
  const world = WORLDS.find((item) => item.id === worldId) ?? WORLDS[0]!;
  const question = questions[questionIndex];
  const totalStars = Object.values(progress.cleared).reduce((sum, item) => sum + item.stars, 0);
  const completedCount = Object.keys(progress.cleared).length;
  const unlocked = useMemo(() => {
    const ids = new Set<string>([LEVEL_SEQUENCE[0]?.id ?? '']);
    for (const item of LEVEL_SEQUENCE) {
      if (progress.cleared[item.id]) {
        const position = LEVEL_SEQUENCE.findIndex((candidate) => candidate.id === item.id);
        const next = LEVEL_SEQUENCE[position + 1];
        if (next) ids.add(next.id);
      }
    }
    return ids;
  }, [progress.cleared]);

  useEffect(() => {
    localStorage.setItem(PROGRESS_KEY, JSON.stringify(progress));
  }, [progress]);

  useEffect(() => {
    localStorage.setItem(LANGUAGE_KEY, language);
    document.documentElement.lang = language;
    document.documentElement.dir = dir;
    document.title = t.title;
  }, [language, dir, t.title]);

  function beginLevel(nextLevel: LevelDef) {
    if (!unlocked.has(nextLevel.id)) return;
    setLevel(nextLevel);
    setQuestions(buildLevelQuestions(nextLevel, randomSeed()));
    setQuestionIndex(0);
    setInput('');
    setAnswered(null);
    setRunCorrect(0);
    setRunPoints(0);
    setResult(null);
    setView('play');
  }

  function submitAnswer(value = input) {
    if (!question || answered !== null) return;
    const isCorrect = answersMatch(question.answer, value);
    setAnswered(isCorrect);
    if (isCorrect) {
      setRunCorrect((current) => current + 1);
      setRunPoints((current) => current + question.points);
    }
    setProgress((current) => ({
      ...current,
      answered: current.answered + 1,
      correct: current.correct + (isCorrect ? 1 : 0),
    }));
  }

  function advance() {
    if (!question || !level) return;
    if (questionIndex + 1 < questions.length) {
      setQuestionIndex((current) => current + 1);
      setInput('');
      setAnswered(null);
      return;
    }
    const stars = runCorrect === questions.length ? 3 : runCorrect / questions.length >= 0.8 ? 2 : runCorrect / questions.length >= 0.6 ? 1 : 0;
    setResult({ correct: runCorrect, total: questions.length, stars, points: runPoints });
    if (stars > 0) {
      setProgress((current) => {
        const previous = current.cleared[level.id];
        return {
          ...current,
          points: current.points + runPoints,
          cleared: {
            ...current.cleared,
            [level.id]: {
              stars: Math.max(previous?.stars ?? 0, stars),
              bestScore: Math.max(previous?.bestScore ?? 0, runCorrect),
              attempts: (previous?.attempts ?? 0) + 1,
            },
          },
        };
      });
    }
    setView('result');
  }

  function resetProgress() {
    if (!window.confirm(t.resetAsk)) return;
    setProgress(EMPTY_PROGRESS);
    setView('home');
  }

  function exportProgress() {
    const blob = new Blob([JSON.stringify({ version: 1, progress }, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = 'math-quest-progress.json';
    link.click();
    URL.revokeObjectURL(url);
  }

  return (
    <main className="free-app" dir={dir}>
      <header className="free-header">
        <button className="brand" onClick={() => setView('home')} aria-label={t.title}>
          <span className="brand-mark">م</span>
          <span>{t.title}</span>
        </button>
        <button className="language-button" onClick={() => setLanguage(language === 'ar' ? 'en' : 'ar')}>
          {language === 'ar' ? 'English' : 'العربية'}
        </button>
      </header>

      <section className="local-notice" role="note">
        <strong>{t.free}</strong>
        <span>{t.local}</span>
      </section>

      {view === 'home' && (
        <>
          <section className="hero">
            <div>
              <p className="eyebrow">{t.free}</p>
              <h1>{t.subtitle}</h1>
              <p>{t.offline}</p>
              <button className="primary-button" onClick={() => setView('worlds')}>{t.start}</button>
            </div>
            <div className="stats-grid">
              <Stat label={t.points} value={progress.points} />
              <Stat label={t.stars} value={totalStars} />
              <Stat label={t.completed} value={`${completedCount}/${LEVEL_SEQUENCE.length}`} />
            </div>
          </section>
          <div className="free-actions">
            <button className="secondary-button" onClick={exportProgress}>{t.save}</button>
            <button className="quiet-button" onClick={resetProgress}>{t.reset}</button>
          </div>
          <p className="install-hint">{t.install}</p>
        </>
      )}

      {view === 'worlds' && (
        <section>
          <div className="section-heading">
            <button className="quiet-button" onClick={() => setView('home')}>{t.back}</button>
            <h1>{t.map}</h1>
          </div>
          <div className="world-grid">
            {WORLDS.map((item) => (
              <button
                className="world-card"
                key={item.id}
                style={{ '--accent': item.accent } as CSSProperties}
                onClick={() => { setWorldId(item.id); setView('levels'); }}
              >
                <span className="eyebrow">{t.period} {gameCopy(item.period, language)} · {item.planHours} {language === 'ar' ? 'ساعة' : 'hours'}</span>
                <strong>{gameCopy(item.name, language)}</strong>
                <small>{gameCopy(TOPIC_LABELS[item.topic], language)}</small>
                <span className="world-progress">{item.levels.filter((itemLevel) => progress.cleared[itemLevel.id]).length}/{item.levels.length}</span>
              </button>
            ))}
          </div>
        </section>
      )}

      {view === 'levels' && (
        <section>
          <div className="section-heading">
            <button className="quiet-button" onClick={() => setView('worlds')}>{t.back}</button>
            <div>
              <p className="eyebrow">{t.period} {gameCopy(world.period, language)}</p>
              <h1>{gameCopy(world.name, language)}</h1>
            </div>
          </div>
          <div className="level-list">
            {world.levels.map((item) => {
              const isUnlocked = unlocked.has(item.id);
              const saved = progress.cleared[item.id];
              return (
                <button
                  className={`level-card ${isUnlocked ? '' : 'is-locked'}`}
                  key={item.id}
                  disabled={!isUnlocked}
                  onClick={() => beginLevel(item)}
                >
                  <span className="level-index">{item.index}</span>
                  <span className="level-copy">
                    <strong>{gameCopy(item.name, language)}</strong>
                    <small>{gameCopy(item.blurb, language)}</small>
                    {!isUnlocked && <small>{t.locked}</small>}
                  </span>
                  <span className="level-stars">{saved ? '★'.repeat(saved.stars) + '☆'.repeat(3 - saved.stars) : '☆☆☆'}</span>
                </button>
              );
            })}
          </div>
        </section>
      )}

      {view === 'play' && level && question && (
        <section className="play-card">
          <div className="section-heading">
            <button className="quiet-button" onClick={() => setView('levels')}>{t.back}</button>
            <div>
              <p className="eyebrow">{gameCopy(world.name, language)}</p>
              <h1>{gameCopy(level.name, language)}</h1>
            </div>
            <span className="question-count">{t.question} {questionIndex + 1} {t.total} {questions.length}</span>
          </div>
          <div className="question-progress"><span style={{ width: `${((questionIndex + 1) / questions.length) * 100}%` }} /></div>
          <div className="question-prompt" dir="auto">{isolateMath(mathCopy(question.prompt, language))}</div>
          {question.kind === 'choice' && question.options ? (
            <div className="answer-options">
              {question.options.map((option) => (
                <button
                  key={option}
                  className={`answer-option ${answered !== null && answersMatch(question.answer, option) ? 'is-correct' : ''}`}
                  disabled={answered !== null}
                  onClick={() => { setInput(option); submitAnswer(option); }}
                >
                  <bdi dir="auto">{isolateMath(mathCopy(option, language))}</bdi>
                </button>
              ))}
            </div>
          ) : (
            <form className="answer-form" onSubmit={(event) => { event.preventDefault(); submitAnswer(); }}>
              <input
                autoFocus
                inputMode="decimal"
                value={input}
                disabled={answered !== null}
                onChange={(event) => setInput(event.target.value)}
                placeholder={t.answer}
                aria-label={t.answer}
              />
              <button className="primary-button" type="submit" disabled={answered !== null || !input.trim()}>{t.submit}</button>
            </form>
          )}
          {answered !== null && (
            <div className={`feedback ${answered ? 'feedback-good' : 'feedback-bad'}`} role="status">
              <strong>{answered ? t.correct : t.incorrect}</strong>
              <p><b>{t.explanation}:</b> {isolateMath(mathCopy(question.explanation, language))}</p>
              <button className="primary-button" onClick={advance}>{questionIndex + 1 < questions.length ? t.next : t.result}</button>
            </div>
          )}
        </section>
      )}

      {view === 'result' && level && result && (
        <section className="result-card">
          <p className="eyebrow">{t.result}</p>
          <h1>{gameCopy(level.name, language)}</h1>
          <div className="result-stars">{'★'.repeat(result.stars)}{'☆'.repeat(3 - result.stars)}</div>
          <p>{t.score}: {result.correct} {t.total} {result.total}</p>
          <p>{t.points}: {result.points}</p>
          <p>{result.stars ? t.passed : t.tryAgain}</p>
          <div className="result-actions">
            {!result.stars && <button className="secondary-button" onClick={() => beginLevel(level)}>{t.review}</button>}
            <button className="primary-button" onClick={() => setView('levels')}>{t.continue}</button>
          </div>
        </section>
      )}

      <footer className="free-footer">
        <span>{t.local}</span>
      </footer>
    </main>
  );
}

function Stat({ label, value }: { label: string; value: string | number }) {
  return <div className="stat-card"><small>{label}</small><strong>{value}</strong></div>;
}

const root = document.getElementById('root');
if (!root) throw new Error('Missing #root element');
createRoot(root).render(<StaticApp />);

if ('serviceWorker' in navigator) {
  window.addEventListener('load', () => {
    navigator.serviceWorker.register(new URL('sw.js', document.baseURI)).catch(() => undefined);
  });
}
