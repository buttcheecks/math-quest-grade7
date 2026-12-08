import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { api, errorMessage, formatDate, localizeServerError } from '../api';
import { useAuth } from '../auth-context';
import { isolateMath } from '../bidi';
import { Avatar } from '../components/Avatar';
import { Button, Card, Modal, PageHeader, Spinner } from '../components/ui';
import { Icon } from '../icons';
import { Link, navigate } from '../router';
import { useToast } from '../toast';
import { MATCH_QUESTION_COUNT, MATCH_QUESTION_SECONDS } from '../../shared/social';
import type {
  AnsweredMatchQuestion,
  MatchEnd,
  MatchHistoryEntry,
  MatchHistoryResponse,
  MatchPlayerState,
  MatchSetup,
  ServerMessage,
} from '../../shared/social';
import { useMatchSocket } from '../useMatchSocket';
import { gameCopy, mathCopy, useLanguage } from '../i18n';

type Mode = 'idle' | 'searching' | 'match' | 'ended';

const OUTCOME_LABEL_AR: Record<MatchEnd['outcome'], string> = {
  win: 'فوز',
  loss: 'خسارة',
  draw: 'تعادل',
  abandoned: 'لم تُحتسب',
};

const REASON_LABEL_AR: Record<MatchEnd['reason'], string> = {
  score: 'مقارنة النقاط',
  time: 'الوقت الإجمالي للإجابات',
  forfeit: 'انسحاب الخصم',
  timeout: 'انتهاء وقت المباراة',
  abandoned: 'انقطاع الطرفين',
};

function playerById(players: MatchPlayerState[], userId: string | undefined): MatchPlayerState | null {
  if (!userId) return null;
  return players.find((player) => player.userId === userId) ?? null;
}

export function ArenaScreen() {
  const { user, updateUser } = useAuth();
  const { push } = useToast();
  const { text, language } = useLanguage();

  const [mode, setMode] = useState<Mode>('idle');
  const [onlineCount, setOnlineCount] = useState(0);
  const [queue, setQueue] = useState<{ position: number; size: number } | null>(null);
  const [match, setMatch] = useState<MatchSetup | null>(null);
  const [questionIndex, setQuestionIndex] = useState(0);
  const [deadline, setDeadline] = useState<number | null>(null);
  const [answerText, setAnswerText] = useState('');
  const [feedback, setFeedback] = useState<AnsweredMatchQuestion | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [myState, setMyState] = useState<MatchPlayerState | null>(null);
  const [opponentState, setOpponentState] = useState<MatchPlayerState | null>(null);
  const [waitingForOpponent, setWaitingForOpponent] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [opponentLeft, setOpponentLeft] = useState(false);
  const [end, setEnd] = useState<MatchEnd | null>(null);
  const [leaveOpen, setLeaveOpen] = useState(false);
  const [now, setNow] = useState(Date.now());
  const [history, setHistory] = useState<MatchHistoryEntry[]>([]);
  const [historyBusy, setHistoryBusy] = useState(true);

  const loadHistory = useCallback(async () => {
    try {
      const response = await api<MatchHistoryResponse>('/api/matches/history');
      setHistory(response.matches.slice(0, 6));
    } catch {
      // History is secondary; the arena stays usable if it fails.
    } finally {
      setHistoryBusy(false);
    }
  }, []);

  useEffect(() => {
    void loadHistory();
  }, [loadHistory]);

  const handleMessage = useCallback(
    (message: ServerMessage) => {
      switch (message.type) {
        case 'hello':
          setOnlineCount(message.onlineCount);
          break;
        case 'queue:joined':
        case 'queue:update':
          setQueue({ position: message.position, size: message.size });
          setMode('searching');
          break;
        case 'queue:left':
          setQueue(null);
          setMode('idle');
          break;
        case 'match:found':
          setMatch(message.match);
          setQuestionIndex(0);
          setDeadline(message.match.questionDeadline);
          setAnswerText('');
          setFeedback(null);
          setNotice(null);
          setMyState(null);
          setOpponentState(null);
          setWaitingForOpponent(false);
          setOpponentLeft(false);
          setEnd(null);
          setSubmitting(false);
          setQueue(null);
          setMode('match');
          break;
        case 'match:state':
          setMatch(message.match);
          setQuestionIndex(message.match.questionIndex);
          setDeadline(message.match.questionDeadline || null);
          setAnswerText('');
          setFeedback(null);
          setNotice(null);
          setMyState(message.match.you);
          setOpponentState(message.match.opponentState);
          setWaitingForOpponent(message.match.you.finished && !message.match.opponentState.finished);
          setOpponentLeft(!message.match.opponentState.connected);
          setSubmitting(false);
          setEnd(null);
          setMode('match');
          break;
        case 'match:progress': {
          const mine = playerById(message.players, user?.id);
          const theirs = message.players.find((player) => player.userId !== user?.id) ?? null;
          if (mine) setMyState(mine);
          if (theirs) setOpponentState(theirs);
          setWaitingForOpponent(Boolean(mine?.finished && !theirs?.finished));
          if (theirs?.connected) setOpponentLeft(false);
          break;
        }
        case 'match:answer':
          setFeedback(message.result);
          setMyState((current) =>
            current
              ? {
                  ...current,
                  score: message.score,
                  answeredCount: message.answeredCount,
                  finished: message.finished,
                }
              : current,
          );
          setQuestionIndex(message.nextIndex);
          setDeadline(message.nextDeadline);
          setAnswerText('');
          setNotice(null);
          setSubmitting(false);
          if (message.finished) setWaitingForOpponent(true);
          break;
        case 'match:question-timeout':
          setFeedback(null);
          setQuestionIndex(message.nextIndex);
          setDeadline(message.nextDeadline);
          setAnswerText('');
          setSubmitting(false);
          setNotice(
            message.finished ? text('انتهى وقت آخر سؤال. بانتظار الخصم…', 'Time is up for the last question. Waiting for the other player…') : text('انتهى وقت السؤال، انتقلنا إلى السؤال التالي.', 'Time is up. Moving to the next question.'),
          );
          if (message.finished) setWaitingForOpponent(true);
          break;
        case 'match:end':
          setEnd(message.end);
          setMatch(null);
          setDeadline(null);
          setFeedback(null);
          setNotice(null);
          setMode('ended');
          setOpponentLeft(false);
          updateUser(message.end.user);
          void loadHistory();
          break;
        case 'match:opponent-left':
          setOpponentLeft(true);
          setNotice(text('غادر الخصم. لديه وقت قصير للعودة قبل احتساب الانسحاب.', 'The other player disconnected. They have a short time to reconnect.'));
          break;
        case 'match:opponent-back':
          setOpponentLeft(false);
          setNotice(text('عاد الخصم إلى المباراة.', 'The other player reconnected.'));
          break;
        case 'error':
          push(localizeServerError(message.code, message.message, language), 'error');
          setSubmitting(false);
          break;
        case 'pong':
          break;
      }
    },
    [loadHistory, push, updateUser, user?.id, text],
  );

  const { status, send } = useMatchSocket(handleMessage);

  // A dropped socket leaves the matchmaking queue; re-join once we are back.
  // The short delay lets a restored match arrive first, so we never queue during a duel.
  const lastSocketStatus = useRef(status);
  useEffect(() => {
    if (status === 'open' && lastSocketStatus.current !== 'open' && mode === 'searching') {
      const timer = setTimeout(() => send({ type: 'queue:join' }), 600);
      lastSocketStatus.current = status;
      return () => clearTimeout(timer);
    }
    lastSocketStatus.current = status;
  }, [mode, send, status]);

  useEffect(() => {
    if (mode !== 'match' || !deadline) return;
    setNow(Date.now());
    const timer = setInterval(() => setNow(Date.now()), 120);
    return () => clearInterval(timer);
  }, [deadline, mode]);

  const question = match && questionIndex < match.questions.length ? match.questions[questionIndex] : null;
  const remainingMs = deadline === null ? 0 : Math.max(0, deadline - now);
  const secondsLeft = Math.ceil(remainingMs / 1000);
  const canAnswer = mode === 'match' && Boolean(question) && remainingMs > 0 && !submitting && status === 'open';
  const timerPercent = deadline && match ? Math.max(0, Math.min(100, (remainingMs / (match.questionMs || MATCH_QUESTION_SECONDS * 1000)) * 100)) : 0;

  const joinQueue = () => {
    if (status !== 'open') {
      push(text('الاتصال المباشر لم يجهز بعد. حاول بعد لحظة.', 'Live connection is not ready yet. Try again shortly.'), 'error');
      return;
    }
    if (send({ type: 'queue:join' })) {
      setMode('searching');
      setNotice(null);
    }
  };

  const leaveQueue = () => {
    send({ type: 'queue:leave' });
    setQueue(null);
    setMode('idle');
  };

  function submitAnswer(value: string) {
    if (!match || !question || !canAnswer) return;
    const answer = value.trim();
    if (!answer) {
      setNotice(text('اكتب إجابتك أولًا.', 'Enter an answer first.'));
      return;
    }
    setSubmitting(true);
    const sent = send({ type: 'match:answer', matchId: match.matchId, questionKey: question.key, answer });
    if (!sent) {
      setSubmitting(false);
      push(text('تعذّر إرسال الإجابة. تحقق من الاتصال.', 'Could not send your answer. Check your connection.'), 'error');
    }
  }

  const confirmLeave = () => {
    if (match) send({ type: 'match:leave', matchId: match.matchId });
    setLeaveOpen(false);
    setMode('idle');
    setMatch(null);
    setEnd(null);
    setFeedback(null);
    setDeadline(null);
    setNotice(null);
    setWaitingForOpponent(false);
  };

  const playAgain = () => {
    setEnd(null);
    setMatch(null);
    setMode('idle');
    setNotice(null);
    if (status === 'open' && send({ type: 'queue:join' })) {
      setMode('searching');
    }
  };

  const recent = useMemo(() => history, [history]);

  if (!user) return null;

  return (
    <div className="page arena-page">
      <PageHeader
        eyebrow={text('الفصل الثالث · الساحة', 'Chapter Three · Arena')}
        title={text('تحدي الرياضيات المباشر', 'Live Math Challenge')}
        description={text('تحديات مباشرة بين لاعبين: خمسة أسئلة، عشرون ثانية لكل سؤال. النتيجة للأدق ثم الأسرع.', 'Live practice between two players: five questions, twenty seconds each. The most accurate player wins; speed breaks ties.')}
        actions={
          <div className="arena-presence" title={text('اللاعبون المتصلون الآن', 'Players online now')}>
            <span className={`presence-dot ${status === 'open' ? 'is-online' : ''}`} />
            <span>{onlineCount.toLocaleString(language)} {text('متصل الآن', 'online now')}</span>
          </div>
        }
      />

      {mode === 'idle' && (
        <div className="arena-grid">
          <section className="arena-hero">
            <div className="arena-hero-glow" aria-hidden="true" />
            <div className="arena-hero-copy">
              <span className="eyebrow">{text('استعد للتحدي', 'Ready for a challenge?')}</span>
              <h2>{text('تدرّب مع لاعب آخر', 'Practice with another player')}</h2>
              <p>
                {text('سنطابقك مع لاعب آخر. تُولَّد الأسئلة على الخادم ولا تُرسل الإجابات الصحيحة إلى جهازك قبل الإجابة، ويُحسم التعادل بزمن الإجابة الإجمالي.', 'We will match you with another player. Questions are generated on the server, and answers are not revealed before you respond. Ties are decided by total answer time.')}
              </p>
              <div className="arena-hero-actions">
                <Button icon="users" onClick={joinQueue} disabled={status !== 'open'}>
                  {text('ابحث عن لاعب', 'Find a player')}
                </Button>
                <Button variant="ghost" icon="users" onClick={() => navigate('/friends')}>
                  {text('الأصدقاء', 'Friends')}
                </Button>
                <Button variant="ghost" icon="chart" onClick={() => navigate('/leaderboard')}>
                  {text('لوحة الصدارة', 'Leaderboard')}
                </Button>
              </div>
              {status !== 'open' && (
                <p className="arena-connection-note">
                  {status === 'connecting' ? text('جارٍ الاتصال…', 'Connecting…') : text('انقطع الاتصال. نحاول إعادة الاتصال تلقائيًا.', 'Connection lost. Reconnecting automatically…')}
                </p>
              )}
            </div>
            <div className="arena-hero-rules">
              <div className="arena-rule">
                <Icon name="book" size={18} />
                <div>
                  <strong>{MATCH_QUESTION_COUNT.toLocaleString(language)} {text('أسئلة', 'questions')}</strong>
                  <span>{text('من مواضيع متنوعة', 'from mixed topics')}</span>
                </div>
              </div>
              <div className="arena-rule">
                <Icon name="clock" size={18} />
                <div>
                  <strong>{MATCH_QUESTION_SECONDS.toLocaleString(language)} {text('ثانية', 'seconds')}</strong>
                  <span>{text('لكل سؤال', 'per question')}</span>
                </div>
              </div>
              <div className="arena-rule">
                <Icon name="trophy" size={18} />
                <div>
                  <strong>{text('مكافآت يومية', 'Daily rewards')}</strong>
                  <span>{text('أول 5 مباريات محسوبة', 'First 5 matches count')}</span>
                </div>
              </div>
            </div>
          </section>

          <Card eyebrow={text('سجلك', 'Your record')} title={text('آخر المباريات', 'Recent matches')} className="arena-history">
            {historyBusy ? (
              <div className="arena-loading"><Spinner size={20} /> {text('جارٍ تحميل السجل…', 'Loading match history…')}</div>
            ) : recent.length === 0 ? (
              <p className="muted">{text('لم تلعب أي مباراة بعد. ابحث عن لاعب لبدء سجلك.', 'You have not played a match yet. Find a player to get started.')}</p>
            ) : (
              <ul className="match-history-list">
                {recent.map((entry) => (
                  <li key={entry.id} className={`match-history-item outcome-${entry.outcome}`}>
                    <span className="match-history-outcome">{gameCopy(OUTCOME_LABEL_AR[entry.outcome], language)}</span>
                    <span className="match-history-opponent">
                      {text('ضد', 'vs.')} <strong>{entry.opponent.username}</strong>
                    </span>
                    <span className="match-history-score" dir="ltr">
                      {entry.you.score.toLocaleString(language)} : {entry.opponent.score.toLocaleString(language)}
                    </span>
                    <span className="match-history-date">{formatDate(entry.endedAt, language)}</span>
                  </li>
                ))}
              </ul>
            )}
            <div className="card-foot">
              <span className="muted">{text('النتائج تحتسب فقط عند اكتمال المباراة.', 'Results count only when a match is completed.')}</span>
            </div>
          </Card>
        </div>
      )}

      {mode === 'searching' && (
        <section className="queue-stage">
          <div className="queue-orbit" aria-hidden="true">
            <span className="queue-ring queue-ring-a" />
            <span className="queue-ring queue-ring-b" />
             <span className="queue-core"><Icon name="book" size={30} /></span>
          </div>
          <h2>{text('نبحث عن لاعب مناسب…', 'Finding a player…')}</h2>
          <p>
            {queue
              ? text(`أنت في قائمة الانتظار: المركز ${queue.position.toLocaleString('ar')} من ${queue.size.toLocaleString('ar')}.`, `You are in queue: position ${queue.position.toLocaleString('en')} of ${queue.size.toLocaleString('en')}.`)
              : text('جارٍ الانضمام إلى قائمة الانتظار…', 'Joining the queue…')}
          </p>
          <Button variant="secondary" icon="refresh" onClick={leaveQueue}>
            {text('إلغاء البحث', 'Cancel search')}
          </Button>
        </section>
      )}

      {mode === 'match' && match && (
        <section className="match-stage">
          <div className="duel-bar">
            <div className="duel-player is-me">
              <Avatar id={user.avatar} size={46} />
              <div>
                <strong>{user.username}</strong>
               <span>{myState?.score.toLocaleString(language) ?? '0'} {text('نقطة', 'points')}</span>
              </div>
            </div>
            <div className="duel-center">
              <span className="duel-progress">
                 {text('السؤال', 'Question')} {(Math.min(questionIndex + 1, match.questions.length)).toLocaleString(language)} {text('من', 'of')}{' '}
                 {match.questions.length.toLocaleString(language)}
              </span>
              <strong className="duel-vs">{text('ضد', 'vs.')}</strong>
            </div>
            <div className="duel-player">
              <Avatar id={match.opponent.avatar} size={46} />
              <div>
                <strong>{match.opponent.username}</strong>
               <span>{opponentState?.score.toLocaleString(language) ?? '0'} {text('نقطة', 'points')}</span>
              </div>
            </div>
          </div>

          {status !== 'open' && (
            <div className="alert alert-info arena-alert" role="status">
              <span className="alert-icon"><Icon name="info" size={18} /></span>
              <div className="alert-body">{text('انقطع الاتصال. نحاول استعادتك داخل المباراة قبل احتساب الانسحاب.', 'Connection lost. Trying to restore your match.')}</div>
            </div>
          )}
          {opponentLeft && status === 'open' && (
            <div className="alert alert-error arena-alert" role="alert">
              <span className="alert-icon"><Icon name="alert" size={18} /></span>
              <div className="alert-body">{text('اللاعب الآخر غير متصل حاليًا. ننتظر عودته.', 'The other player is offline. Waiting for them to reconnect.')}</div>
            </div>
          )}

          {feedback && (
            <div className={`match-feedback ${feedback.correct ? 'is-correct' : 'is-wrong'}`} role="status">
              <span className="match-feedback-icon">
                <Icon name={feedback.correct ? 'check' : 'alert'} size={18} />
              </span>
              <div>
                <strong>{feedback.correct ? text('إجابة صحيحة!', 'Correct!') : text('إجابة غير صحيحة', 'Not quite')}</strong>
                {!feedback.correct && (
                  <span>
                    {text('الإجابة الصحيحة:', 'Correct answer:')} <b dir="auto">{isolateMath(feedback.correctAnswer)}</b>
                  </span>
                )}
                 <p>{isolateMath(mathCopy(feedback.explanation, language))}</p>
              </div>
            </div>
          )}

          {notice && <div className="match-notice" role="status">{notice}</div>}

          {!question || waitingForOpponent ? (
            <div className="match-waiting">
              <Spinner size={26} />
               <h2>{waitingForOpponent ? text('أكملت أسئلتك!', 'You finished your questions!') : text('جارٍ تجهيز السؤال…', 'Preparing the question…')}</h2>
               <p>{waitingForOpponent ? text('بانتظار انتهاء اللاعب الآخر لحساب النتيجة النهائية.', 'Waiting for the other player before calculating the result.') : text('لحظة من فضلك.', 'One moment, please.')}</p>
              {waitingForOpponent && opponentState && (
                <p className="muted">
                   {text('أجاب اللاعب الآخر عن', 'The other player answered')} {opponentState.answeredCount.toLocaleString(language)} {text('من', 'of')}{' '}
                   {match.questions.length.toLocaleString(language)}.
                </p>
              )}
            </div>
          ) : (
            <div className="match-question">
              <div className={`match-timer ${secondsLeft <= 5 ? 'is-urgent' : ''}`}>
                <div className="match-timer-head">
                   <span><Icon name="clock" size={15} /> {text('الوقت المتبقي', 'Time left')}</span>
                   <strong>{secondsLeft.toLocaleString(language)} {text('ث', 'sec')}</strong>
                </div>
                <div className="match-timer-track">
                  <span style={{ width: `${timerPercent}%` }} />
                </div>
              </div>

              <div className="match-question-body">
                <div className="match-question-meta">
                  <span className={`difficulty-pill difficulty-${question.difficulty}`}>
                     {question.difficulty === 'easy' ? text('سهل', 'Easy') : question.difficulty === 'medium' ? text('متوسط', 'Medium') : text('صعب', 'Hard')}
                  </span>
                   <span className="match-question-points">{question.points.toLocaleString(language)} {text('نقطة', 'points')}</span>
                </div>
                 <h2 className="match-prompt" dir="auto">{isolateMath(mathCopy(question.prompt, language))}</h2>

                {question.options ? (
                  <div className="match-options">
                    {question.options.map((option) => (
                      <button
                        key={option}
                        type="button"
                        className="match-option"
                        disabled={!canAnswer}
                        onClick={() => submitAnswer(option)}
                      >
                        <span dir="auto">{isolateMath(option)}</span>
                      </button>
                    ))}
                  </div>
                ) : (
                  <form
                    className="match-answer-form"
                    onSubmit={(event) => {
                      event.preventDefault();
                      submitAnswer(answerText);
                    }}
                  >
                     <label htmlFor="match-answer">{text('إجابتك', 'Your answer')}</label>
                    <div className="match-answer-row">
                      <input
                        id="match-answer"
                        value={answerText}
                        onChange={(event) => setAnswerText(event.target.value)}
                        disabled={!canAnswer}
                        inputMode="text"
                        autoComplete="off"
                        dir="auto"
                        maxLength={80}
                         placeholder={text('اكتب الإجابة…', 'Enter your answer…')}
                      />
                      <Button type="submit" icon="check" disabled={!canAnswer || !answerText.trim()} loading={submitting}>
                         {text('أرسل', 'Submit')}
                      </Button>
                    </div>
                  </form>
                )}
                 {remainingMs <= 0 && <p className="match-time-up">{text('انتهى وقت هذا السؤال. ننتقل تلقائيًا…', 'Time is up. Moving on…')}</p>}
              </div>

              <div className="match-footer">
                <span className="muted">
                   {myState ? text(`أجبت عن ${myState.answeredCount.toLocaleString('ar')} من ${match.questions.length.toLocaleString('ar')}`, `You answered ${myState.answeredCount.toLocaleString('en')} of ${match.questions.length.toLocaleString('en')}`) : `${text('السؤال', 'Question')} ${(questionIndex + 1).toLocaleString(language)}`}
                </span>
                <Button variant="danger" size="sm" icon="logout" onClick={() => setLeaveOpen(true)}>
                   {text('مغادرة المباراة', 'Leave match')}
                </Button>
              </div>
            </div>
          )}
        </section>
      )}

      {mode === 'ended' && end && (
        <section className={`match-result result-${end.outcome}`}>
          <div className="match-result-glow" aria-hidden="true" />
           <span className="eyebrow">{text('انتهى التحدي', 'Challenge complete')}</span>
           <h2>{gameCopy(OUTCOME_LABEL_AR[end.outcome], language)}</h2>
           <p className="match-result-reason">{text('حُسمت النتيجة بـ', 'Result: ')}{gameCopy(REASON_LABEL_AR[end.reason], language)}.</p>

          <div className="match-result-board">
            <div className="result-side is-me">
              <Avatar id={end.you.avatar} size={56} />
              <strong>{end.you.username}</strong>
               <span className="result-score">{end.you.score.toLocaleString(language)}</span>
              <small>
                 {end.you.correctCount.toLocaleString(language)} {text('إجابات صحيحة', 'correct answers')} · {(end.you.totalTimeMs / 1000).toFixed(1)} {text('ث', 'sec')}
              </small>
            </div>
            <span className="result-divider">:</span>
            <div className="result-side">
              <Avatar id={end.opponent.avatar} size={56} />
              <strong>{end.opponent.username}</strong>
               <span className="result-score">{end.opponent.score.toLocaleString(language)}</span>
              <small>
                 {end.opponent.correctCount.toLocaleString(language)} {text('إجابات صحيحة', 'correct answers')} · {(end.opponent.totalTimeMs / 1000).toFixed(1)} {text('ث', 'sec')}
              </small>
            </div>
          </div>

          <div className="match-reward">
            <Icon name="spark" size={18} />
            <span>
               {text('مكافأتك:', 'Your reward:')} <strong>{end.pointsAwarded.toLocaleString(language)}</strong> {text('نقطة و', 'points and')}
               <strong> {end.xpAwarded.toLocaleString(language)}</strong> {text('خبرة', 'XP')}
               {end.outcome === 'abandoned' ? text(' (لم تُمنح مكافأة)', ' (no reward awarded)') : ''}.
            </span>
          </div>

          <div className="match-result-actions">
             <Button icon="book" onClick={playAgain} disabled={status !== 'open'}>
               {text('تحدٍ آخر', 'Play again')}
            </Button>
            <Button variant="ghost" icon="home" onClick={() => navigate('/')}>
               {text('العودة إلى الرئيسية', 'Back to home')}
            </Button>
            <Link to="/leaderboard" className="text-link">
               {text('شاهد ترتيبك', 'View your ranking')} <Icon name="arrow-left" size={14} />
            </Link>
          </div>
        </section>
      )}

       <Modal open={leaveOpen} onClose={() => setLeaveOpen(false)} title={text('مغادرة المباراة', 'Leave match')} size="sm">
         <p>{text('إذا غادرت الآن فستُحتسب المباراة خسارة لك وفوزًا للاعب الآخر. هل تريد المتابعة؟', 'If you leave now, this will count as a loss for you and a win for the other player. Continue?')}</p>
        <div className="modal-actions">
           <Button variant="secondary" onClick={() => setLeaveOpen(false)}>{text('أكمل المباراة', 'Keep playing')}</Button>
           <Button variant="danger" onClick={confirmLeave}>{text('مغادرة', 'Leave')}</Button>
        </div>
      </Modal>
    </div>
  );
}
