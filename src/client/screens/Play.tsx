import { useCallback, useEffect, useState, type FormEvent } from 'react';
import {
  LEVEL_SEQUENCE,
  nextLevel,
  starsFor,
  TOPIC_LABELS,
  type AnsweredQuestion,
  type AttemptView,
  type FinishResult,
  type PublicQuestion,
  getLevel,
  worldOfLevel,
} from '../../shared/game';
import { buildLevelQuestions, createSeed } from '../../server/game/questions';
import { answersMatch } from '../../server/game/answers';
import { useAuth } from '../auth-context';
import { isolateMath } from '../bidi';
import { Alert, BackLink, Button, Card, Spinner } from '../components/ui';
import { Icon } from '../icons';
import { navigate } from '../router';
import { playGameSound } from '../sounds';
import { gameCopy, mathCopy, useLanguage } from '../i18n';
import { readLocalProgress, recordLocalResult } from '../local-progress';

const DIFFICULTY_LABELS = { easy: 'مبتدئ', medium: 'متوسط', hard: 'صعب' } as const;

function StarRow({ stars, className = '' }: { stars: number; className?: string }) {
  return (
    <span className={`star-row ${className}`.trim()} role="img" aria-label={`${stars} من 3 نجوم`}>
      {[0, 1, 2].map((index) => (
        <span key={index} className={`star ${index < stars ? 'is-on' : ''}`}>
          <Icon name="star" size={22} />
        </span>
      ))}
    </span>
  );
}

function QuestionCard({
  attempt,
  question,
  index,
  answer,
  setAnswer,
  feedback,
  submitting,
  onSubmit,
  onNext,
  finishing,
}: {
  attempt: AttemptView;
  question: PublicQuestion;
  index: number;
  answer: string;
  setAnswer: (value: string) => void;
  feedback: AnsweredQuestion | null;
  submitting: boolean;
  onSubmit: () => void;
  onNext: () => void;
  finishing: boolean;
}) {
  const { text, language } = useLanguage();
  const selected = answer.trim();
  const last = index + 1 >= attempt.questions.length;

  function handleSubmit(event: FormEvent) {
    event.preventDefault();
    onSubmit();
  }

  return (
    <Card className="question-card">
      <div className="question-top">
        <span className="question-count">
          {text('السؤال', 'Question')} {question.index} {text('من', 'of')} {question.total}
        </span>
        <span className="question-tags">
          <span className="tag">{gameCopy(TOPIC_LABELS[question.topic], language)}</span>
          <span className="tag">{gameCopy(DIFFICULTY_LABELS[question.difficulty], language)}</span>
          <span className="tag tag-points">
            <Icon name="spark" size={12} /> {question.points} {text('نقطة', 'points')}
          </span>
          {attempt.level.capstone ? (
            <span className="tag tag-capstone">
              <Icon name="check" size={12} /> {text('تحدٍ ختامي', 'Capstone')}
            </span>
          ) : null}
        </span>
      </div>

      <div
        key={`${attempt.id}-${index}`}
        className="question-prompt"
        dir={language === 'ar' ? 'rtl' : 'ltr'}
        aria-live="polite"
        aria-atomic="true"
      >
        {isolateMath(mathCopy(question.prompt, language))}
      </div>

      <form onSubmit={handleSubmit} className="answer-form">
        {question.kind === 'choice' && question.options ? (
            <div className="choice-grid" role="group" aria-label={text('اختر الإجابة', 'Choose an answer')}>
            {question.options.map((option) => {
              const isSelected = selected === option;
              const isCorrect = feedback?.correctAnswer === option;
              const isWrong = Boolean(feedback && isSelected && !feedback.correct);
              const tone = isCorrect ? 'is-correct' : isWrong ? 'is-wrong' : isSelected ? 'is-selected' : '';
              return (
                <button
                  key={option}
                  type="button"
                  className={`choice-option ${tone}`}
                  onClick={() => setAnswer(option)}
                  disabled={Boolean(feedback) || submitting}
                  aria-pressed={isSelected}
                >
                  <span className="choice-mark" aria-hidden="true">
                    {isCorrect ? <Icon name="check" size={15} /> : isWrong ? <Icon name="alert" size={15} /> : ''}
                  </span>
                  <span className="choice-text" dir="auto">
                    {isolateMath(option)}
                  </span>
                </button>
              );
            })}
          </div>
        ) : (
          <div className="field answer-field">
            <label htmlFor="answer-input">{text('إجابتك', 'Your answer')}</label>
            <input
              id="answer-input"
              className="input answer-input"
              value={answer}
              onChange={(event) => setAnswer(event.target.value)}
              placeholder={text('اكتب العدد أو النسبة…', 'Enter a number or fraction…')}
              autoComplete="off"
              inputMode="text"
              dir="auto"
              autoFocus
              disabled={Boolean(feedback) || submitting}
              aria-describedby="answer-hint"
            />
            <p className="field-hint" id="answer-hint">
              {text('يمكنك استخدام الأرقام العربية أو الإنجليزية، والكسور مثل 3/4.', 'You can use Arabic or English numerals and fractions such as 3/4.')}
            </p>
          </div>
        )}

        {feedback ? (
          <div key={`feedback-${feedback.key}`} className="question-feedback">
            <Alert tone={feedback.correct ? 'success' : 'error'} title={feedback.correct ? text('إجابة صحيحة!', 'Correct!') : text('إجابة غير صحيحة', 'Not quite')}>
              {!feedback.correct ? (
                <p className="feedback-answer">
                  {text('الإجابة الصحيحة:', 'Correct answer:')} <strong dir="auto">{isolateMath(feedback.correctAnswer)}</strong>
                </p>
              ) : null}
              <p className="feedback-explanation">{isolateMath(mathCopy(feedback.explanation, language))}</p>
              {feedback.correct ? <p className="feedback-points">+{feedback.pointsEarned} {text('نقطة', 'points')}</p> : null}
            </Alert>
          </div>
        ) : null}

        <div className="answer-actions">
          {feedback ? (
            <Button type="button" icon={last ? 'crown' : 'arrow-left'} loading={finishing} onClick={onNext}>
              {last ? text('عرض النتيجة', 'See results') : text('السؤال التالي', 'Next question')}
            </Button>
          ) : (
            <Button type="submit" icon="check" loading={submitting} disabled={!selected}>
              {text('تأكيد الإجابة', 'Submit answer')}
            </Button>
          )}
        </div>
      </form>
    </Card>
  );
}

function ResultCard({
  result,
  onRetry,
  onMap,
  onNext,
}: {
  result: FinishResult;
  onRetry: () => void;
  onMap: () => void;
  onNext: () => void;
}) {
  const { text, language } = useLanguage();
  const accuracy = Math.round(result.accuracy * 100);
  const title = result.stars === 3 ? text('إتقان كامل', 'Excellent work!') : result.stars === 2 ? text('أداء قوي', 'Strong effort') : result.stars === 1 ? text('لقد عبرت', 'Level passed') : text('حاول مرة أخرى', 'Try again');

  return (
    <div className="page play-page">
      <div className="result-shell">
        <Card className={`result-card result-${result.stars}`}>
          <span className="eyebrow">{text('اكتملت المحاولة', 'Practice complete')}</span>
          <h1>{title}</h1>
          <p className="result-level">
            {gameCopy(result.worldName, language)} · {gameCopy(result.levelName, language)}
          </p>
          <StarRow stars={result.stars} className="result-stars" />
          <div className="result-stats">
            <div>
              <span>{text('الإجابات الصحيحة', 'Correct answers')}</span>
              <strong>
                {result.correct} {text('من', 'of')} {result.total}
              </strong>
            </div>
            <div>
              <span>{text('الدقة', 'Accuracy')}</span>
              <strong>{accuracy}%</strong>
            </div>
            <div>
              <span>{text('النقاط', 'Points')}</span>
              <strong>+{result.pointsAwarded}</strong>
            </div>
            <div>
              <span>{text('الخبرة', 'XP')}</span>
              <strong>+{result.xpAwarded}</strong>
            </div>
          </div>

          <div className="result-notes">
            {result.firstClear ? (
              <span className="result-note">
                <Icon name="check" size={15} /> {text('أول إكمال لهذا المستوى على هذا الجهاز', 'First clear on this device')}
              </span>
            ) : (
              <span className="result-note muted-note">
                <Icon name="refresh" size={15} /> {text('النتيجة محفوظة على هذا الجهاز', 'Result saved on this device')}
              </span>
            )}
            {result.capstoneBonus ? (
              <span className="result-note">
                <Icon name="spark" size={15} /> {text('مكافأة إكمال الوحدة', 'Unit completion bonus')}
              </span>
            ) : null}
            {result.isNewBest ? (
              <span className="result-note">
                <Icon name="spark" size={15} /> {text('رقمك القياسي الجديد', 'New personal best')}
              </span>
            ) : null}
          </div>

          <div className="result-actions">
            {result.unlockedNextLevelId ? (
              <Button icon="arrow-left" onClick={onNext}>
                {text('المستوى التالي', 'Next level')}
              </Button>
            ) : null}
            <Button variant="secondary" icon="refresh" onClick={onRetry}>
              {text('أعد المحاولة', 'Try again')}
            </Button>
            <Button variant="ghost" icon="map" onClick={onMap}>
              {text('خريطة العوالم', 'World map')}
            </Button>
          </div>
        </Card>
      </div>
    </div>
  );
}

export function PlayScreen({ levelId }: { levelId: string }) {
  const { user, settings } = useAuth();
  const { text, language } = useLanguage();
  const [attempt, setAttempt] = useState<AttemptView | null>(null);
  const [solutions, setSolutions] = useState<ReturnType<typeof buildLevelQuestions>>([]);
  const [index, setIndex] = useState(0);
  const [answer, setAnswer] = useState('');
  const [feedback, setFeedback] = useState<AnsweredQuestion | null>(null);
  const [score, setScore] = useState(0);
  const [answeredCount, setAnsweredCount] = useState(0);
  const [result, setResult] = useState<FinishResult | null>(null);
  const [loading, setLoading] = useState(true);
  const [submitting, setSubmitting] = useState(false);
  const [finishing, setFinishing] = useState(false);
  const [error, setError] = useState('');

  const begin = useCallback(async () => {
    setLoading(true);
    setError('');
    setResult(null);
    setFeedback(null);
    setAnswer('');
    setIndex(0);
    setScore(0);
    setAnsweredCount(0);
    try {
      const level = getLevel(levelId);
      if (!level) throw new Error('Unknown level');
      const world = worldOfLevel(level);
      const generated = buildLevelQuestions(level, createSeed());
      setSolutions(generated);
      const questions: PublicQuestion[] = generated.map(({ answer: _answer, explanation: _explanation, ...question }) => question);
      setAttempt({
        id: `local-${Date.now()}`,
        level: {
          id: level.id,
          name: level.name,
          worldId: world.id,
          worldName: world.name,
          worldNumeral: world.numeral,
          accent: world.accent,
          capstone: level.capstone,
          questionCount: level.questionCount,
        },
        status: 'active',
        questions,
        answered: [],
        score: 0,
        correctCount: 0,
        startedAt: new Date().toISOString(),
      });
    } catch {
      setError(language === 'en' ? 'Could not prepare this level.' : 'تعذّر تجهيز المستوى.');
      setAttempt(null);
    } finally {
      setLoading(false);
    }
  }, [levelId, language]);

  useEffect(() => {
    void begin();
  }, [begin]);

  async function submit() {
    if (!attempt || submitting || feedback) return;
    const question = attempt.questions[index];
    if (!question) return;
    const value = answer.trim();
    if (!value) {
      setError(text('اكتب إجابتك أولًا.', 'Enter an answer first.'));
      return;
    }
    setError('');
    setSubmitting(true);
    const solution = solutions[index];
    if (!solution) {
      setSubmitting(false);
      return;
    }
    const correct = answersMatch(solution.answer, value);
    const outcome: AnsweredQuestion = {
      key: question.key,
      answer: value,
      correct,
      correctAnswer: solution.answer,
      explanation: solution.explanation,
      pointsEarned: correct ? solution.points : 0,
    };
    setFeedback(outcome);
    playGameSound(correct ? 'correct' : 'incorrect', settings?.soundEnabled ?? false);
    setScore((current) => current + outcome.pointsEarned);
    setAnsweredCount((current) => current + 1);
    setAttempt((current) => current ? {
      ...current,
      answered: [...current.answered, outcome],
      score: current.score + outcome.pointsEarned,
      correctCount: current.correctCount + (correct ? 1 : 0),
    } : current);
    setSubmitting(false);
  }

  function finish() {
    if (!attempt || finishing || !user) return;
    setError('');
    setFinishing(true);
    const total = attempt.questions.length;
    const correct = attempt.answered.filter((item) => item.correct).length;
    const stars = starsFor(correct, total);
    const oldProgress = readLocalProgress().levels[attempt.level.id];
    const oldBest = oldProgress?.bestScore ?? 0;
    const previous = recordLocalResult(attempt.level.id, correct, total, score);
    const sequenceIndex = LEVEL_SEQUENCE.findIndex((item) => item.id === attempt.level.id);
    const next = nextLevel(attempt.level.id);
    setResult({
      attemptId: attempt.id,
      levelId: attempt.level.id,
      levelName: attempt.level.name,
      worldId: attempt.level.worldId,
      worldName: attempt.level.worldName,
      capstone: attempt.level.capstone,
      total,
      correct,
      accuracy: total ? correct / total : 0,
      stars,
      score,
      bestScore: previous.bestScore,
      previousBest: oldBest,
      isNewBest: correct > oldBest,
      pointsAwarded: score,
      xpAwarded: 0,
      firstClear: !oldProgress?.stars && stars > 0,
      capstoneBonus: false,
      unlockedNextLevelId: stars > 0 && sequenceIndex >= 0 ? next?.id ?? null : null,
      unlockedNextWorldId: null,
      user,
    });
    playGameSound('levelComplete', settings?.soundEnabled ?? false);
    setFinishing(false);
  }

  function next() {
    if (!attempt) return;
    if (index + 1 >= attempt.questions.length) {
      void finish();
      return;
    }
    setIndex((current) => current + 1);
    setAnswer('');
    setFeedback(null);
    setError('');
  }

  if (result) {
    return (
      <ResultCard
        result={result}
        onRetry={() => void begin()}
        onMap={() => navigate('/adventure')}
        onNext={() => result.unlockedNextLevelId && navigate(`/play/${result.unlockedNextLevelId}`)}
      />
    );
  }

  if (loading) {
    return (
      <div className="page play-page">
        <Card className="game-loading">
          <Spinner size={22} />
          <span>{text('جارٍ تجهيز أسئلتك…', 'Preparing your questions…')}</span>
        </Card>
      </div>
    );
  }

  if (!attempt) {
    return (
      <div className="page play-page">
        <BackLink to="/adventure">{text('العودة إلى الخريطة', 'Back to map')}</BackLink>
        <Card className="game-error">
          <Icon name="alert" size={20} />
          <div>
            <strong>{text('تعذّر بدء هذا المستوى', 'Could not start this level')}</strong>
            <p>{error || text('تحقق من اتصالك ثم حاول مجددًا.', 'Check your connection and try again.')}</p>
          </div>
          <Button variant="secondary" icon="refresh" onClick={() => void begin()}>
            {text('حاول مجددًا', 'Try again')}
          </Button>
        </Card>
      </div>
    );
  }

  const question = attempt.questions[index];
  if (!question) {
    return (
      <div className="page play-page">
        <Card className="game-error">
          <Icon name="alert" size={20} />
          <div>
            <strong>{text('انتهت الأسئلة', 'No questions left')}</strong>
            <p>{text('لم يعد هناك سؤال متاح في هذه المحاولة.', 'There are no more questions in this practice run.')}</p>
          </div>
          <Button icon="map" onClick={() => navigate('/adventure')}>
            {text('العودة إلى الخريطة', 'Back to map')}
          </Button>
        </Card>
      </div>
    );
  }

  const percent = Math.round((answeredCount / attempt.questions.length) * 100);

  return (
    <div className="page play-page">
      <div className="play-top">
        <BackLink to="/adventure">{text('الخريطة', 'Map')}</BackLink>
        <div className="play-heading">
          <span className="eyebrow">
            {gameCopy(attempt.level.worldName, language)} · {text('العالم', 'World')} {attempt.level.worldNumeral}
          </span>
          <h1>{attempt.level.name}</h1>
        </div>
        <div className="play-score">
          <span>{text('النقاط', 'Points')}</span>
          <strong>{score}</strong>
        </div>
      </div>

      <div className="play-progress">
        <div
          className="play-progress-track"
          role="progressbar"
          aria-valuemin={0}
          aria-valuemax={100}
          aria-valuenow={percent}
          aria-label={text('تقدم المحاولة', 'Practice progress')}
        >
          <div className="play-progress-fill" style={{ width: `${percent}%` }} />
        </div>
        <span>
          {answeredCount} {text('من', 'of')} {attempt.questions.length}
        </span>
      </div>

      {error ? (
        <div className="play-alert">
          <Alert tone="error">{error}</Alert>
        </div>
      ) : null}

      <QuestionCard
        attempt={attempt}
        question={question}
        index={index}
        answer={answer}
        setAnswer={setAnswer}
        feedback={feedback}
        submitting={submitting}
        onSubmit={() => void submit()}
        onNext={next}
        finishing={finishing}
      />
    </div>
  );
}
