import type { CSSProperties } from 'react';
import { useAuth } from '../auth-context';
import { Avatar } from '../components/Avatar';
import { XpBar } from '../components/XpBar';
import { Button, Card, Stat } from '../components/ui';
import { Icon } from '../icons';
import { formatDate } from '../api';
import { TITLES } from '../../shared/catalog';
import { Link, navigate } from '../router';
import { gameCopy, useLanguage } from '../i18n';
import { TOPIC_LABELS } from '../../shared/game';

const WORLDS = [
  { numeral: 'I', name: 'الإحداثيات والأعداد السالبة', topic: 'coordinates' as const, accent: '#f0c15c' },
  { numeral: 'II', name: 'الأعداد الموجّهة والزوايا', topic: 'negatives' as const, accent: '#86efac' },
  { numeral: 'III', name: 'الإحداثيات والأشكال المتطابقة', topic: 'transformations' as const, accent: '#93c5fd' },
  { numeral: 'IV', name: 'القوى والجذور والتعابير', topic: 'powers' as const, accent: '#c4b5fd' },
  { numeral: 'V', name: 'التعبيرات والمساحات والمجسمات', topic: 'algebra' as const, accent: '#fca5a5' },
  { numeral: 'VI', name: 'البيانات والتكرار النسبي', topic: 'data' as const, accent: '#67e8f9' },
  { numeral: 'VII', name: 'المعادلات ومبرهنة فيثاغورس', topic: 'equations' as const, accent: '#fda4af' },
  { numeral: 'VIII', name: 'التطبيقات والهندسة والمراجعة', topic: 'integrated' as const, accent: '#a5b4fc' },
];

export function HubScreen() {
  const { user, me } = useAuth();
  const { text, language } = useLanguage();
  if (!user || !me) return null;
  const accuracy = user.accuracy === null ? '—' : `${Math.round(user.accuracy * 100)}%`;
  const titleName = gameCopy(TITLES.find((title) => title.id === user.title)?.name ?? 'مبتدئ', language);

  return (
    <div className="page hub">
      <section className="hero-panel">
        <div className="hero-runes" aria-hidden="true">
          <span>∑</span>
          <span>π</span>
          <span>√</span>
        </div>
        <div className="hero-copy">
          <span className="eyebrow">{text('الفصل الأول · الصحوة', 'Chapter One · Getting Started')}</span>
          <h1>
            {text('أهلًا بعودتك،', 'Welcome back,')} <span className="hero-name">{user.username}</span>
          </h1>
          <p>
            {text(`${titleName} في ماث كويست. ثماني وحدات و48 مستوى تنتظرك — كل إجابة تُقيَّم على الخادم، وكل نجمة توضح تقدمك.`, `${titleName}. Eight units and 48 levels of practice await. Your answers are checked securely, and every star marks your progress.`)}
          </p>
          <div className="hero-actions">
            <Button icon="map" onClick={() => navigate('/adventure')}>
              {text('ابدأ المغامرة', 'Explore the map')}
            </Button>
            <Button variant="ghost" icon="user" onClick={() => navigate('/profile')}>
              {text('خصّص ملفك', 'Customize profile')}
            </Button>
          </div>
        </div>
        <div className="hero-portrait">
          <div className="portrait-aura" aria-hidden="true" />
          <Avatar id={user.avatar} size={132} label={text(`صورة ${user.username}`, `${user.username}'s avatar`)} />
          <div className="portrait-badge">
            <span>{text('المستوى', 'Level')}</span>
            <strong>{user.level}</strong>
          </div>
        </div>
      </section>

      <div className="hub-grid">
        <Card eyebrow={text('تقدمك', 'Your progress')} title={text('سجل التقدم', 'Progress record')} className="legend-card">
          <XpBar user={user} />
          <div className="stat-grid">
            <Stat label={text('النقاط', 'Points')} value={user.points.toLocaleString(language)} icon="spark" />
            <Stat label={text('الدقة', 'Accuracy')} value={accuracy} icon="chart" />
            <Stat label={text('تمت الإجابة', 'Answered')} value={user.totalAnswered.toLocaleString(language)} icon="book" />
            <Stat label={text('السلسلة', 'Streak')} value={text(`${user.streak} يوم`, `${user.streak} days`)} icon="star" />
          </div>
          <div className="card-foot">
            <span className="muted">{text('انضم في', 'Joined')} {formatDate(user.createdAt, language)}</span>
            <Link to="/profile" className="text-link">
              {text('عرض الملف الكامل', 'View full profile')} <Icon name="arrow-left" size={14} />
            </Link>
          </div>
        </Card>

        <Card
          eyebrow={text('ماث كويست', 'Math Quest')}
          title={text('عوالم ماث كويست', 'Math Quest Worlds')}
          className="realm-card"
          action={
            <Button size="sm" icon="map" onClick={() => navigate('/adventure')}>
              {text('افتح الخريطة', 'Open map')}
            </Button>
          }
        >
          <div className="realm-locked-note realm-open-note">
            <Icon name="map" size={15} />
            <span>{text('تتقدّم المستويات تتابعيًا: أكمل المستوى لتفتح المستوى التالي.', 'Levels unlock in order. Complete a level to open the next one.')}</span>
          </div>
          <ol className="world-path" aria-label={text('عوالم ماث كويست', 'Math Quest worlds')}>
            {WORLDS.map((world) => (
              <li key={world.numeral} className="world-node" style={{ '--world-accent': world.accent } as CSSProperties}>
                <span className="world-sigil">{world.numeral}</span>
                <span className="world-copy">
                    <strong>{gameCopy(world.name, language)}</strong>
                    <small>{gameCopy(TOPIC_LABELS[world.topic], language)}</small>
                </span>
                <Icon name="spark" size={14} className="world-lock" />
              </li>
            ))}
          </ol>
        </Card>

        <Card eyebrow={text('الحساب', 'Account')} title={text('الأمان والوصول', 'Security and access')} className="security-card">
          <div className="security-list">
            <div className="security-item">
              <span className="security-icon"><Icon name="shield" size={18} /></span>
              <div>
                  <strong>{text('أكواد الاسترداد', 'Recovery codes')}</strong>
                <span className={me.recoveryCodesRemaining <= 2 ? 'text-warn' : 'muted'}>
                  {me.recoveryCodesRemaining} {text('من 6 متبقية', 'of 6 remaining')}
                </span>
              </div>
            </div>
            <div className="security-item">
              <span className="security-icon"><Icon name="monitor" size={18} /></span>
              <div>
                  <strong>{text('الجلسات النشطة', 'Active sessions')}</strong>
                  <span className="muted">{me.activeSessions} {text('جهاز مسجّل الدخول', 'signed-in devices')}</span>
              </div>
            </div>
            <div className="security-item">
              <span className="security-icon"><Icon name="lock" size={18} /></span>
              <div>
                  <strong>{text('حماية كلمة المرور', 'Password protection')}</strong>
                  <span className="muted">{text('مشفّرة بـ Argon2id', 'Protected with Argon2id')}</span>
              </div>
            </div>
          </div>
          <Button variant="secondary" className="full-width" icon="settings" onClick={() => navigate('/settings')}>
            {text('إدارة الأمان', 'Manage security')}
          </Button>
        </Card>
      </div>

      <section className="hub-social">
        <div className="hub-social-copy">
          <span className="eyebrow">{text('الفصل الثالث · الرفاق', 'Chapter Three · Friends')}</span>
          <h2>{text('تحدَّ أصدقاءك في الساحة', 'Practice with friends')}</h2>
          <p>
            {text('مبارزات مباشرة واحد ضد واحد بخمسة أسئلة وعشرين ثانية لكل سؤال. أضف أصدقاءك، راقب من هو متصل الآن، وتسلّق لوحة الصدارة بنقاطك.', 'Try live one-on-one rounds with five questions. Add friends, see who is online, and compare scores on the leaderboard.')}
          </p>
        </div>
        <div className="hub-social-actions">
          <Button icon="users" onClick={() => navigate('/arena')}>
            {text('ادخل الساحة', 'Open arena')}
          </Button>
          <Button variant="ghost" icon="users" onClick={() => navigate('/friends')}>
            {text('الأصدقاء', 'Friends')}
          </Button>
          <Button variant="ghost" icon="trophy" onClick={() => navigate('/leaderboard')}>
            {text('لوحة الصدارة', 'Leaderboard')}
          </Button>
        </div>
      </section>

      <section className="coming-panel">
        <div className="coming-icon"><Icon name="book" size={26} /></div>
        <div>
          <span className="eyebrow">{text('كيف تلعب', 'How to play')}</span>
          <h2>{text('خمسة أسئلة لكل مستوى', 'Five questions per level')}</h2>
          <p>
            {text('أجب عن خمسة أسئلة في كل مستوى. الإجابات الصحيحة تمنحك نقاطًا وخبرة، وثلاث إجابات صحيحة تكفي لإكمال المستوى. اجمع النجوم لمتابعة تقدمك.', 'Answer five questions per level. Correct answers earn points and experience; three correct answers complete a level. Collect stars to track your progress.')}
          </p>
        </div>
      </section>
    </div>
  );
}
