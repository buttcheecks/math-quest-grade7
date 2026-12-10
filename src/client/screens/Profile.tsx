import { useState } from 'react';
import { AVATARS, TITLES, type AvatarId, type TitleId } from '../../shared/catalog';
import type { PublicUser } from '../../shared/types';
import { api, errorMessage, formatDate } from '../api';
import { useAuth } from '../auth-context';
import { Avatar } from '../components/Avatar';
import { XpBar } from '../components/XpBar';
import { Button, Card, PageHeader, Stat } from '../components/ui';
import { Icon } from '../icons';
import { navigate } from '../router';
import { useToast } from '../toast';
import { gameCopy, useLanguage } from '../i18n';

export function ProfileScreen() {
  const { user, me, updateUser } = useAuth();
  const { push } = useToast();
  const { text, language } = useLanguage();
  const [avatar, setAvatar] = useState<AvatarId>(user?.avatar ?? 'ember');
  const [title, setTitle] = useState<TitleId>(user?.title ?? 'apprentice');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  if (!user || !me) return null;

  const dirty = avatar !== user.avatar || title !== user.title;
  const accuracy = user.accuracy === null ? '—' : `${Math.round(user.accuracy * 100)}%`;
  const selectedTitle = gameCopy(TITLES.find((item) => item.id === title)?.name ?? 'مبتدئ', language);
  const roleName = user.role === 'owner'
    ? text('مالك المنصة', 'Platform owner')
    : user.role === 'teacher'
      ? text('معلم', 'Teacher')
      : text('طالب', 'Student');

  async function save() {
    setError('');
    setBusy(true);
    try {
      const result = await api<{ user: PublicUser }>('/api/profile', {
        method: 'PATCH',
        body: { avatar, title },
      });
      updateUser(result.user);
      push(text('تم تحديث الملف الشخصي.', 'Profile updated.'), 'success');
    } catch (caught) {
      setError(errorMessage(caught));
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="page">
      <PageHeader
        eyebrow={text('الملف الشخصي', 'Profile')}
        title={text('تخصيص الملف', 'Customize your profile')}
        description={text('اختر الصورة واللقب اللذين يظهران في ملفك الشخصي.', 'Choose the avatar and title shown on your profile.')}
        actions={
          <Button variant="secondary" icon="settings" onClick={() => navigate('/settings')}>
            {text('إعدادات الأمان', 'Account settings')}
          </Button>
        }
      />

      <section className="profile-banner">
        <div className="profile-banner-aura" aria-hidden="true" />
        <Avatar id={user.avatar} size={104} label={text(`صورة ${user.username}`, `${user.username}'s avatar`)} />
        <div className="profile-identity">
          <span className="profile-title">{gameCopy(TITLES.find((item) => item.id === user.title)?.name ?? 'مبتدئ', language)}</span>
          <h2>{user.username}</h2>
          <p>
            {text('المستوى', 'Level')} {user.level} · {user.points.toLocaleString(language)} {text('نقطة', 'points')} · {text('انضم في', 'Joined')} {formatDate(user.createdAt, language)}
          </p>
          <div className="profile-xp">
            <XpBar user={user} />
          </div>
        </div>
      </section>

      <div className="profile-grid">
        <Card eyebrow={text('التخصيص', 'Customization')} title={text('خصّص ملفك الشخصي', 'Customize your profile')}>
          {error ? <p className="inline-error" role="alert">{error}</p> : null}
          <div className="avatar-grid" role="group" aria-label={text('اختر صورة رمزية', 'Choose an avatar')}>
            {AVATARS.map((option) => (
              <button
                key={option.id}
                type="button"
                className={`avatar-choice ${avatar === option.id ? 'is-selected' : ''}`}
                onClick={() => setAvatar(option.id)}
                aria-pressed={avatar === option.id}
              >
                <Avatar id={option.id} size={54} />
                <span>{gameCopy(option.name, language)}</span>
              </button>
            ))}
          </div>

          <div className="field">
            <label htmlFor="title-select">{text('اللقب', 'Title')}</label>
            <select
              id="title-select"
              className="input select"
              value={title}
              onChange={(event) => setTitle(event.target.value as TitleId)}
            >
              {TITLES.map((option) => (
                <option key={option.id} value={option.id}>
                  {gameCopy(option.name, language)} · {gameCopy(option.rarity, language)}
                </option>
              ))}
            </select>
          </div>

          <div className="save-row">
            <span className="muted">
              {text('معاينة:', 'Preview:')} <strong>{selectedTitle}</strong>
            </span>
            <Button loading={busy} disabled={!dirty} icon="check" onClick={() => void save()}>
              {text('حفظ التغييرات', 'Save changes')}
            </Button>
          </div>
        </Card>

        <div className="stack">
          <Card eyebrow={text('السجل', 'Record')} title={text('الإحصاءات', 'Statistics')}>
            <div className="stat-grid">
              <Stat label={text('النقاط', 'Points')} value={user.points.toLocaleString(language)} icon="spark" />
              <Stat label={text('الدقة', 'Accuracy')} value={accuracy} icon="chart" />
              <Stat label={text('الأسئلة المجابة', 'Questions answered')} value={user.totalAnswered.toLocaleString(language)} icon="book" />
              <Stat label={text('الإجابات الصحيحة', 'Correct answers')} value={user.totalCorrect.toLocaleString(language)} icon="check" />
              <Stat label={text('المباريات المكسوبة', 'Matches won')} value={user.wins.toLocaleString(language)} icon="crown" />
              <Stat label={text('المباريات المفقودة', 'Matches lost')} value={user.losses.toLocaleString(language)} icon="shield" />
            </div>
            <p className="muted card-note">
              {text('تتحدث هذه الإحصاءات تلقائيًا أثناء اللعب. تُحتسب النتائج التنافسية دائمًا على الخادم.', 'These statistics update as you play. Competitive results are always calculated on the server.')}
            </p>
          </Card>

          <Card eyebrow={text('الحساب', 'Account')} title={text('نظرة سريعة', 'Overview')}>
            <dl className="detail-list">
              <div>
                <dt>{text('اسم المستخدم', 'Username')}</dt>
                <dd>{user.username}</dd>
              </div>
              <div>
                <dt>{text('الدور', 'Role')}</dt>
                <dd>{roleName}</dd>
              </div>
              <div>
                <dt>{text('أكواد الاسترداد', 'Recovery codes')}</dt>
                <dd>{me.recoveryCodesRemaining} {text('من 6 متبقية', 'of 6 remaining')}</dd>
              </div>
              <div>
                <dt>{text('الجلسات النشطة', 'Active sessions')}</dt>
                <dd>{me.activeSessions}</dd>
              </div>
            </dl>
            <div className="account-actions">
              <Button variant="ghost" size="sm" icon="key" onClick={() => navigate('/settings')}>
                {text('إدارة الاسترداد', 'Manage recovery')}
              </Button>
              <Button variant="ghost" size="sm" icon="monitor" onClick={() => navigate('/settings')}>
                {text('إدارة الأجهزة', 'Manage devices')}
              </Button>
            </div>
          </Card>
        </div>
      </div>

      <p className="profile-footnote">
        <Icon name="shield" size={14} /> {text('لا نجمع اسمك الحقيقي أو بريدك الإلكتروني ولا نعرضهما أبدًا.', 'We do not collect or display your real name or email address.')}
      </p>
    </div>
  );
}
