import { useCallback, useEffect, useState, type FormEvent } from 'react';
import type { MeResponse, PlayerSettings, SessionInfo } from '../../shared/types';
import { api, ApiError, errorMessage, formatDate, timeAgo } from '../api';
import { useAuth } from '../auth-context';
import { RecoveryCodeList } from '../components/RecoveryCodes';
import { Alert, Button, Card, Field, Modal, PageHeader, Toggle } from '../components/ui';
import { Icon } from '../icons';
import { useToast } from '../toast';
import { useLanguage } from '../i18n';

function deviceName(userAgent: string | null, english = false): string {
  if (!userAgent) return english ? 'Unknown browser' : 'متصفح غير معروف';
  const browser = /Firefox/i.test(userAgent)
    ? (english ? 'Firefox' : 'فايرفوكس')
    : /Edg\//i.test(userAgent)
      ? (english ? 'Edge' : 'إيدج')
      : /Chrome/i.test(userAgent)
        ? (english ? 'Chrome' : 'كروم')
        : /Safari/i.test(userAgent)
          ? (english ? 'Safari' : 'سفاري')
          : (english ? 'Browser' : 'متصفح');
  const platform = /Android/i.test(userAgent)
    ? (english ? 'Android' : 'أندرويد')
    : /iPhone|iPad|iPod/i.test(userAgent)
      ? 'iOS'
      : /Windows/i.test(userAgent)
        ? (english ? 'Windows' : 'ويندوز')
        : /Macintosh|Mac OS/i.test(userAgent)
          ? (english ? 'Mac' : 'ماك')
          : /Linux/i.test(userAgent)
            ? (english ? 'Linux' : 'لينكس')
            : (english ? 'Device' : 'جهاز');
  return english ? `${browser} on ${platform}` : `${browser} على ${platform}`;
}

function playTestSound(): void {
  try {
    const AudioCtor = window.AudioContext;
    if (!AudioCtor) return;
    const ctx = new AudioCtor();
    const notes = [523.25, 659.25, 783.99];
    notes.forEach((frequency, index) => {
      const oscillator = ctx.createOscillator();
      const gain = ctx.createGain();
      oscillator.type = 'sine';
      oscillator.frequency.value = frequency;
      const start = ctx.currentTime + index * 0.09;
      gain.gain.setValueAtTime(0.0001, start);
      gain.gain.exponentialRampToValueAtTime(0.08, start + 0.02);
      gain.gain.exponentialRampToValueAtTime(0.0001, start + 0.24);
      oscillator.connect(gain).connect(ctx.destination);
      oscillator.start(start);
      oscillator.stop(start + 0.26);
    });
    window.setTimeout(() => void ctx.close(), 800);
  } catch {
    // الصوت تحسين إضافي؛ لا ينبغي لسياق محظور أن يعطّل الإعدادات.
  }
}

type RecoveryStage = 'closed' | 'confirm' | 'codes';

export function SettingsScreen() {
  const { user, settings, me, updateSettings, setRecoveryRemaining, applyMe, refresh, logout } = useAuth();
  const { push } = useToast();
  const { text, language } = useLanguage();

  const [prefs, setPrefs] = useState<PlayerSettings | null>(settings);
  const [savingPrefs, setSavingPrefs] = useState(false);
  const [prefsError, setPrefsError] = useState('');

  const [currentPassword, setCurrentPassword] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [passwordBusy, setPasswordBusy] = useState(false);
  const [passwordError, setPasswordError] = useState('');
  const [passwordFields, setPasswordFields] = useState<Record<string, string>>({});

  const [sessions, setSessions] = useState<SessionInfo[] | null>(null);
  const [sessionsError, setSessionsError] = useState('');
  const [revoking, setRevoking] = useState<string | null>(null);

  const [recoveryStage, setRecoveryStage] = useState<RecoveryStage>('closed');
  const [recoveryPassword, setRecoveryPassword] = useState('');
  const [recoveryCodes, setRecoveryCodes] = useState<string[]>([]);
  const [recoveryError, setRecoveryError] = useState('');
  const [recoveryBusy, setRecoveryBusy] = useState(false);

  const [logoutAllOpen, setLogoutAllOpen] = useState(false);
  const [logoutAllBusy, setLogoutAllBusy] = useState(false);

  const loadSessions = useCallback(async () => {
    setSessionsError('');
    try {
      const result = await api<{ sessions: SessionInfo[] }>('/api/account/sessions');
      setSessions(result.sessions);
    } catch (caught) {
      setSessionsError(errorMessage(caught));
    }
  }, []);

  useEffect(() => {
    void loadSessions();
  }, [loadSessions]);

  if (!user || !settings || !me || !prefs) return null;

  const prefsDirty =
    prefs.language !== settings.language ||
    prefs.soundEnabled !== settings.soundEnabled ||
    prefs.reducedMotion !== settings.reducedMotion ||
    prefs.showOnline !== settings.showOnline;

  async function savePreferences() {
    setPrefsError('');
    setSavingPrefs(true);
    try {
      const result = await api<{ settings: PlayerSettings }>('/api/settings', {
        method: 'PATCH',
        body: {
          language: prefs!.language,
          soundEnabled: prefs!.soundEnabled,
          reducedMotion: prefs!.reducedMotion,
          showOnline: prefs!.showOnline,
        },
      });
      updateSettings(result.settings);
      setPrefs(result.settings);
      push(text('تم حفظ التفضيلات.', 'Preferences saved.'), 'success');
    } catch (caught) {
      setPrefsError(errorMessage(caught));
    } finally {
      setSavingPrefs(false);
    }
  }

  async function changePassword(event: FormEvent) {
    event.preventDefault();
    setPasswordError('');
    setPasswordFields({});
    if (newPassword.length < 8) {
      setPasswordFields({ newPassword: text('استخدم 8 أحرف على الأقل.', 'Use at least 8 characters.') });
      return;
    }
    if (!/\p{L}/u.test(newPassword) || !/\d/.test(newPassword)) {
      setPasswordFields({ newPassword: text('ضمّن حرفًا واحدًا ورقمًا واحدًا على الأقل.', 'Include at least one letter and one number.') });
      return;
    }
    if (newPassword !== confirmPassword) {
      setPasswordFields({ confirmPassword: text('كلمتا المرور غير متطابقتين.', 'The passwords do not match.') });
      return;
    }
    setPasswordBusy(true);
    try {
      const result = await api<MeResponse & { message: string }>('/api/account/password', {
        method: 'POST',
        body: { currentPassword, newPassword },
      });
      applyMe(result);
      setCurrentPassword('');
      setNewPassword('');
      setConfirmPassword('');
      push(result.message, 'success');
      await loadSessions();
    } catch (caught) {
      if (caught instanceof ApiError) {
        setPasswordError(caught.message);
        setPasswordFields(caught.fields ?? {});
      } else {
        setPasswordError(errorMessage(caught));
      }
    } finally {
      setPasswordBusy(false);
    }
  }

  async function revokeSession(session: SessionInfo) {
    setRevoking(session.id);
    setSessionsError('');
    try {
      await api(`/api/account/sessions/${encodeURIComponent(session.id)}`, { method: 'DELETE' });
      if (session.current) {
        await refresh();
        return;
      }
      push('تم تسجيل خروج الجهاز.', 'success');
      await loadSessions();
      await refresh();
    } catch (caught) {
      setSessionsError(errorMessage(caught));
    } finally {
      setRevoking(null);
    }
  }

  async function generateCodes(event: FormEvent) {
    event.preventDefault();
    setRecoveryError('');
    setRecoveryBusy(true);
    try {
      const result = await api<{ recoveryCodes: string[] }>('/api/account/recovery-codes', {
        method: 'POST',
        body: { password: recoveryPassword },
      });
      setRecoveryCodes(result.recoveryCodes);
      setRecoveryRemaining(result.recoveryCodes.length);
      setRecoveryPassword('');
      setRecoveryStage('codes');
      push('تم إنشاء أكواد استرداد جديدة. احفظها الآن.', 'success');
    } catch (caught) {
      setRecoveryError(errorMessage(caught));
    } finally {
      setRecoveryBusy(false);
    }
  }

  function closeRecovery() {
    if (recoveryStage === 'codes') return;
    setRecoveryStage('closed');
    setRecoveryPassword('');
    setRecoveryError('');
  }

  async function logoutAll() {
    setLogoutAllBusy(true);
    try {
      await api('/api/account/logout-all', { method: 'POST' });
      setLogoutAllOpen(false);
      push('تم تسجيل الخروج من كل الأجهزة.', 'success');
      await logout();
    } catch (caught) {
      push(errorMessage(caught), 'error');
      setLogoutAllBusy(false);
    }
  }

  return (
    <div className="page">
      <PageHeader
        eyebrow={text('الحساب', 'Account')}
        title={text('الإعدادات', 'Settings')}
        description={text('تحكم في تفضيلاتك وكلمة المرور وأكواد الاسترداد والأجهزة المسجّلة.', 'Manage your preferences, password, recovery codes, and signed-in devices.')}
      />

      <div className="settings-grid">
        <Card eyebrow={text('التفضيلات', 'Preferences')} title={text('تفضيلات اللعبة', 'Game preferences')} className="settings-preferences">
          {prefsError ? <p className="inline-error" role="alert">{prefsError}</p> : null}
          <div className="toggle-stack">
            <label className="field">
              <span>{text('لغة الواجهة', 'Interface language')}</span>
              <select
                className="select"
                value={prefs.language}
                onChange={(event) => setPrefs({ ...prefs, language: event.target.value as PlayerSettings['language'] })}
              >
                <option value="ar">العربية</option>
                <option value="en">English</option>
              </select>
              <small className="field-hint">{text('اختر لغة عرض اللعبة.', 'Choose the language used in the game.')}</small>
            </label>
            <Toggle
              checked={prefs.soundEnabled}
              onChange={(next) => {
                setPrefs({ ...prefs, soundEnabled: next });
                if (next) playTestSound();
              }}
              label={text('المؤثرات الصوتية', 'Sound effects')}
              description={text('نغمات قصيرة للمكافآت وأحداث الواجهة.', 'Short tones for rewards and interface events.')}
            />
            <Toggle
              checked={prefs.reducedMotion}
              onChange={(next) => setPrefs({ ...prefs, reducedMotion: next })}
              label={text('تقليل الحركة', 'Reduce motion')}
              description={text('خفّف الرسوم المتحركة المحيطة والانتقالات.', 'Reduce ambient animation and transitions.')}
            />
            <Toggle
              checked={prefs.showOnline}
              onChange={(next) => setPrefs({ ...prefs, showOnline: next })}
              label={text('إظهار حالة الاتصال', 'Show online status')}
              description={text('اسمح للأصدقاء برؤية وقت اتصالك. يمكنك تغيير ذلك في أي وقت.', 'Let friends see when you are online. You can change this at any time.')}
            />
          </div>
          <div className="save-row">
            {prefs.soundEnabled ? (
              <Button variant="ghost" size="sm" icon="spark" onClick={playTestSound}>
                {text('اختبار الصوت', 'Test sound')}
              </Button>
            ) : (
              <span className="muted">{text('معاينة الصوت متاحة عند التفعيل.', 'Turn on sound effects to preview them.')}</span>
            )}
            <Button loading={savingPrefs} disabled={!prefsDirty} icon="check" onClick={() => void savePreferences()}>
              {text('حفظ التفضيلات', 'Save preferences')}
            </Button>
          </div>
        </Card>

        <Card eyebrow={text('الأمان', 'Security')} title={text('تغيير كلمة المرور', 'Change password')}>
          {passwordError ? <Alert tone="error">{passwordError}</Alert> : null}
          <form onSubmit={changePassword} noValidate>
            <Field
              label={text('كلمة المرور الحالية', 'Current password')}
              type="password"
              autoComplete="current-password"
              value={currentPassword}
              onChange={(event) => setCurrentPassword(event.target.value)}
              error={passwordFields.currentPassword}
              maxLength={128}
            />
            <div className="form-row">
              <Field
                label={text('كلمة المرور الجديدة', 'New password')}
                type="password"
                autoComplete="new-password"
                value={newPassword}
                onChange={(event) => setNewPassword(event.target.value)}
                error={passwordFields.newPassword}
                maxLength={128}
              />
              <Field
                label={text('تأكيد كلمة المرور الجديدة', 'Confirm new password')}
                type="password"
                autoComplete="new-password"
                value={confirmPassword}
                onChange={(event) => setConfirmPassword(event.target.value)}
                error={passwordFields.confirmPassword}
                maxLength={128}
              />
            </div>
            <p className="muted card-note">{text('تغيير كلمة المرور يسجّل الخروج من كل جهاز آخر.', 'Changing your password signs out other devices.')}</p>
            <Button type="submit" loading={passwordBusy} icon="lock" disabled={!currentPassword || !newPassword}>
              {text('تحديث كلمة المرور', 'Update password')}
            </Button>
          </form>
        </Card>

        <Card eyebrow={text('الاسترداد', 'Recovery')} title={text('أكواد الاسترداد', 'Recovery codes')}>
          <div className="security-list compact">
            <div className="security-item">
              <span className="security-icon"><Icon name="key" size={18} /></span>
              <div>
                <strong>{me.recoveryCodesRemaining} {text('من 6 أكواد متبقية', 'of 6 codes remaining')}</strong>
                <span className="muted">{text('يمكن لكل كود إعادة تعيين كلمة المرور مرة واحدة.', 'Each code can reset your password once.')}</span>
              </div>
            </div>
          </div>
          <p className="muted card-note">
            {text('إنشاء أكواد جديدة يبطل كل الأكواد القديمة فورًا. احفظ المجموعة الجديدة قبل إغلاق النافذة.', 'Creating new codes immediately invalidates all old codes. Save the new set before closing this window.')}
          </p>
          <Button variant="secondary" icon="refresh" onClick={() => setRecoveryStage('confirm')}>
            {text('إنشاء أكواد جديدة', 'Generate new codes')}
          </Button>
        </Card>

        <Card eyebrow={text('الأجهزة', 'Devices')} title={text('الجلسات النشطة', 'Active sessions')} className="sessions-card">
          {sessionsError ? <p className="inline-error" role="alert">{sessionsError}</p> : null}
          {sessions === null ? (
            <p className="muted">{text('جارٍ تحميل الجلسات…', 'Loading sessions…')}</p>
          ) : sessions.length === 0 ? (
            <p className="muted">{text('لا توجد جلسات نشطة.', 'No active sessions.')}</p>
          ) : (
            <ul className="session-list">
              {sessions.map((session) => (
                <li key={session.id} className="session-item">
                  <span className="session-icon"><Icon name="monitor" size={18} /></span>
                  <div className="session-copy">
                    <strong>
                      {deviceName(session.userAgent, language === 'en')}
                      {session.current ? <span className="badge badge-current">{text('هذا الجهاز', 'This device')}</span> : null}
                    </strong>
                    <span className="muted">
                      {text('سُجّل الدخول في', 'Signed in')} {formatDate(session.createdAt, language)} · {text('نشط', 'active')} {timeAgo(session.lastSeenAt, language)}
                    </span>
                  </div>
                  <Button
                    variant="ghost"
                    size="sm"
                    icon="trash"
                    loading={revoking === session.id}
                    onClick={() => void revokeSession(session)}
                    aria-label={text(`تسجيل الخروج من ${deviceName(session.userAgent)}`, `Sign out ${deviceName(session.userAgent, true)}`)}
                  >
                    {session.current ? text('تسجيل الخروج', 'Sign out') : text('إبطال', 'Revoke')}
                  </Button>
                </li>
              ))}
            </ul>
          )}
        </Card>

        <Card eyebrow={text('الحساب', 'Account')} title={text('تفاصيل الحساب', 'Account details')}>
          <dl className="detail-list">
            <div>
              <dt>{text('اسم المستخدم', 'Username')}</dt>
              <dd>{user.username}</dd>
            </div>
            <div>
              <dt>{text('الدور', 'Role')}</dt>
              <dd>
                {user.role === 'owner'
                  ? text('مالك المنصة', 'Platform owner')
                  : user.role === 'teacher'
                    ? text('معلم', 'Teacher')
                    : text('طالب', 'Student')}
              </dd>
            </div>
            <div>
              <dt>{text('تاريخ الإنشاء', 'Created')}</dt>
              <dd>{formatDate(user.createdAt, true, language)}</dd>
            </div>
            <div>
              <dt>{text('الخصوصية', 'Privacy')}</dt>
              <dd>{settings.showOnline ? text('حالة الاتصال ظاهرة', 'Online status visible') : text('حالة الاتصال مخفية', 'Online status hidden')}</dd>
            </div>
          </dl>
          <Button variant="secondary" icon="logout" onClick={() => void logout()}>
            {text('تسجيل الخروج من هذا الجهاز', 'Sign out this device')}
          </Button>
        </Card>

        <Card eyebrow={text('منطقة الخطر', 'Danger zone')} title={text('تسجيل الخروج من كل مكان', 'Sign out everywhere')} className="danger-card">
          <p className="muted">
            {text('يُبطل هذا كل جلسة على كل جهاز، بما فيها هذا الجهاز. ستحتاج إلى اسم المستخدم وكلمة المرور لتسجيل الدخول مجددًا.', 'This signs out every device, including this one. You will need your username and password to sign in again.')}
          </p>
          <Button variant="danger" icon="logout" onClick={() => setLogoutAllOpen(true)}>
            {text('تسجيل الخروج من كل الأجهزة', 'Sign out all devices')}
          </Button>
        </Card>
      </div>

      <Modal
        open={recoveryStage !== 'closed'}
        onClose={closeRecovery}
        title={recoveryStage === 'codes' ? text('أكواد الاسترداد الجديدة', 'New recovery codes') : text('إنشاء أكواد استرداد جديدة', 'Generate new recovery codes')}
        size="lg"
        hideClose={recoveryStage === 'codes'}
      >
        {recoveryStage === 'codes' ? (
          <div className="recovery-step">
            <Alert tone="success" title={text('الأكواد القديمة أصبحت غير صالحة', 'Old codes are no longer valid')}>
              {text('احفظ هذه المجموعة الجديدة الآن. أي شخص يملك كودًا يستطيع إعادة تعيين حسابك.', 'Save this new set now. Anyone with a code can reset your account.')}
            </Alert>
            <RecoveryCodeList codes={recoveryCodes} filename={`${user.username}-recovery-codes.txt`} />
            <Button className="full-width" onClick={() => setRecoveryStage('closed')} icon="check">
              {text('حفظت هذه الأكواد', 'I saved these codes')}
            </Button>
          </div>
        ) : (
          <form onSubmit={generateCodes} className="recovery-step">
            <p>
              {text('سيستبدل هذا أكواد الاسترداد الستة جميعها. أدخل كلمة المرور لتأكيد أنك أنت.', 'This replaces all six recovery codes. Enter your password to confirm your identity.')}
            </p>
            {recoveryError ? <Alert tone="error">{recoveryError}</Alert> : null}
            <Field
              label={text('كلمة المرور', 'Password')}
              type="password"
              autoComplete="current-password"
              value={recoveryPassword}
              onChange={(event) => setRecoveryPassword(event.target.value)}
              autoFocus
              maxLength={128}
            />
            <div className="modal-actions">
              <Button variant="ghost" type="button" onClick={() => setRecoveryStage('closed')}>
                {text('إلغاء', 'Cancel')}
              </Button>
              <Button type="submit" loading={recoveryBusy} icon="refresh" disabled={!recoveryPassword}>
                إنشاء الأكواد
              </Button>
            </div>
          </form>
        )}
      </Modal>

      <Modal open={logoutAllOpen} onClose={() => setLogoutAllOpen(false)} title="تسجيل الخروج من كل مكان؟" size="sm">
        <p>سيتم تسجيل الخروج من كل جهاز، بما في ذلك هذا الجهاز. يبقى تقدمك آمنًا.</p>
        <div className="modal-actions">
          <Button variant="ghost" onClick={() => setLogoutAllOpen(false)}>
            إلغاء
          </Button>
          <Button variant="danger" loading={logoutAllBusy} icon="logout" onClick={() => void logoutAll()}>
            تسجيل الخروج من الكل
          </Button>
        </div>
      </Modal>
    </div>
  );
}
