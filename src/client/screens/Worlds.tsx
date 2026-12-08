import { useEffect, useState, type CSSProperties } from 'react';
import {
  TOPIC_LABELS,
  type Difficulty,
  type LevelView,
  type WorldsResponse,
  type WorldView,
} from '../../shared/game';
import { buildLocalWorldsResponse } from '../local-progress';
import { Button, Card, PageHeader, Spinner, Stat } from '../components/ui';
import { Icon } from '../icons';
import { navigate } from '../router';
import { gameCopy, useLanguage } from '../i18n';

const DIFFICULTY_LABELS_AR: Record<Difficulty, string> = {
  easy: 'مبتدئ',
  medium: 'متوسط',
  hard: 'صعب',
};

function StarRow({ stars, label }: { stars: number; label: string }) {
  return (
    <span className="star-row" role="img" aria-label={label}>
      {[0, 1, 2].map((index) => (
        <span key={index} className={`star ${index < stars ? 'is-on' : ''}`}>
          <Icon name="star" size={14} />
        </span>
      ))}
    </span>
  );
}

function LevelRow({ level, onPlay }: { level: LevelView; onPlay: (id: string) => void }) {
  const { text, language } = useLanguage();
  const status = !level.unlocked
    ? text('مقفل', 'Locked')
    : level.cleared
      ? text(`أفضل نتيجة ${level.bestScore}`, `Best score ${level.bestScore}`)
      : text('متاح الآن', 'Available');
  const levelName = gameCopy(level.name, language);

  return (
    <button
      type="button"
      className={`level-row ${level.unlocked ? '' : 'is-locked'} ${level.capstone ? 'is-capstone' : ''}`}
      onClick={() => onPlay(level.id)}
      disabled={!level.unlocked}
      aria-label={`${levelName} — ${status}`}
    >
      <span className="level-medallion" aria-hidden="true">
        {level.unlocked ? <Icon name={level.capstone ? 'check' : 'book'} size={17} /> : <Icon name="lock" size={15} />}
      </span>
      <span className="level-copy">
        <span className="level-title">
          {levelName}
          {level.capstone ? <span className="level-capstone-tag">{text('تحدي ختامي', 'Capstone')}</span> : null}
        </span>
        <span className="level-meta">
          {gameCopy(level.blurb, language)} · {gameCopy(DIFFICULTY_LABELS_AR[level.difficulty], language)} · {level.questionCount} {text('أسئلة', 'questions')}
        </span>
      </span>
      <span className="level-side">
        {level.unlocked ? <StarRow stars={level.stars} label={text(`${level.stars} من 3 نجوم`, `${level.stars} of 3 stars`)} /> : null}
        <span className={`level-state ${level.cleared ? 'is-cleared' : ''}`}>{status}</span>
      </span>
    </button>
  );
}

function WorldCard({ world, onPlay }: { world: WorldView; onPlay: (id: string) => void }) {
  const { text, language } = useLanguage();
  const cleared = world.levels.filter((level) => level.cleared).length;
  return (
    <section
      className={`world-card ${world.unlocked ? '' : 'is-locked'}`}
      style={{ '--world-accent': world.accent } as CSSProperties}
      aria-label={gameCopy(world.name, language)}
    >
      <header className="world-card-head">
        <span className="world-emblem" aria-hidden="true">
          {world.unlocked ? world.numeral : <Icon name="lock" size={17} />}
        </span>
        <div className="world-card-copy">
          <span className="eyebrow">
            {text('الفترة', 'Period')} {gameCopy(world.period, language)} · {world.planHours.toLocaleString(language)} {text('ساعة', 'hours')}
          </span>
          <h2>{gameCopy(world.name, language)}</h2>
          <p>{gameCopy(world.summary, language)}</p>
        </div>
        <div className="world-card-score">
          <span className="world-stars" aria-label={text(`${world.stars} من ${world.maxStars} نجمة`, `${world.stars} of ${world.maxStars} stars`)}>
            <Icon name="star" size={14} /> {world.stars} {text('من', 'of')} {world.maxStars}
          </span>
          <span>
            {cleared} {text('من', 'of')} {world.levels.length} {text('مكتمل', 'completed')}
          </span>
        </div>
      </header>
      <div className="level-list">
        {world.levels.map((level) => (
          <LevelRow key={level.id} level={level} onPlay={onPlay} />
        ))}
      </div>
      <footer className="world-card-foot">
        <span>{gameCopy(TOPIC_LABELS[world.topic], language)}</span>
        {!world.unlocked ? <span>{text('يُفتح بعد إكمال العالم السابق', 'Unlock by completing the previous world')}</span> : null}
      </footer>
    </section>
  );
}

export function WorldsScreen() {
  const { text, language } = useLanguage();
  const [worlds, setWorlds] = useState<WorldsResponse | null>(null);
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    function load() {
      setWorlds(buildLocalWorldsResponse());
      setError('');
      setLoading(false);
    }
    load();
    window.addEventListener('math-quest-local-progress', load);
    return () => {
      window.removeEventListener('math-quest-local-progress', load);
    };
  }, []);

  const currentLevel = worlds?.worlds
    .flatMap((world) => world.levels)
    .find((level) => level.id === worlds.currentLevelId);

  return (
    <div className="page worlds-page">
      <PageHeader
        eyebrow={text('خريطة المغامرة', 'Learning map')}
        title={text('عوالم ماث كويست', 'Math Quest Worlds')}
        description={text('تسع وحدات متتابعة. أجب عن أسئلة كل مستوى لتجمع النجوم وتفتح المستوى التالي. يُحفظ تقدمك على هذا الجهاز فقط.', 'Explore nine learning units. Answer each level’s questions to earn stars and unlock the next level. Your progress is saved only on this device.')}
        actions={
          currentLevel ? (
            <Button icon="book" onClick={() => navigate(`/play/${currentLevel.id}`)}>
              {text('تابع من', 'Continue at')} {gameCopy(currentLevel.name, language)}
            </Button>
          ) : null
        }
      />

      {loading ? (
        <Card className="game-loading">
          <Spinner size={22} />
          <span>{text('جارٍ رسم خريطة العوالم…', 'Loading the world map…')}</span>
        </Card>
      ) : null}

      {error ? (
        <Card className="game-error">
          <Icon name="alert" size={20} />
          <div>
            <strong>{text('تعذّر تحميل الخريطة', 'Could not load the map')}</strong>
            <p>{error}</p>
          </div>
        </Card>
      ) : null}

      {worlds ? (
        <>
          <section className="adventure-overview" aria-label={text('ملخص التقدم', 'Progress summary')}>
            <Stat label={text('النجوم', 'Stars')} value={`${worlds.totalStars} ${text('من', 'of')} ${worlds.maxStars}`} icon="star" />
            <Stat
              label={text('المستويات المكتملة', 'Levels completed')}
              value={`${worlds.clearedLevels} ${text('من', 'of')} ${worlds.totalLevels}`}
              icon="check"
            />
            <Stat
              label={text('المحطة الحالية', 'Current level')}
              value={currentLevel ? gameCopy(currentLevel.name, language) : text('اكتملت الرحلة', 'Journey complete')}
              icon="map"
              hint={currentLevel ? `${text('العالم', 'World')} ${currentLevel.index}` : undefined}
            />
          </section>

          <div className="world-map">
            {worlds.worlds.map((world) => (
              <WorldCard key={world.id} world={world} onPlay={(id) => navigate(`/play/${id}`)} />
            ))}
          </div>
        </>
      ) : null}
    </div>
  );
}
