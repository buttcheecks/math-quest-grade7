import { useState, type FormEvent } from 'react';
import type { MeResponse } from '../../shared/types';
import { api, ApiError, errorMessage } from '../api';
import { useAuth } from '../auth-context';
import { RecoveryCodeList } from '../components/RecoveryCodes';
import { Alert, Button, Field } from '../components/ui';
import { useToast } from '../toast';
import { navigate } from '../router';

type OwnerSetupResponse = MeResponse & { recoveryCodes: string[] };

export function OwnerSetupScreen() {
  const { applyMe } = useAuth();
  const { push } = useToast();
  const [secret, setSecret] = useState('');
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [setup, setSetup] = useState<OwnerSetupResponse | null>(null);

  async function submit(event: FormEvent) {
    event.preventDefault();
    setError('');
    if (secret.trim().length < 32) {
      setError('أدخل رمز التهيئة الذي ضبطته في Render.');
      return;
    }
    if (password.length < 8 || !/\p{L}/u.test(password) || !/\d/.test(password)) {
      setError('يجب أن تتكون كلمة المرور من 8 أحرف على الأقل، وأن تحتوي على حرف ورقم.');
      return;
    }
    if (password !== confirmPassword) {
      setError('كلمتا المرور غير متطابقتين.');
      return;
    }

    setBusy(true);
    try {
      const result = await api<OwnerSetupResponse>('/api/auth/owner-bootstrap', {
        method: 'POST',
        headers: { 'X-MQ-Owner-Bootstrap': secret.trim() },
        body: { password },
      });
      setSetup(result);
    } catch (caught) {
      setError(caught instanceof ApiError ? caught.message : errorMessage(caught));
    } finally {
      setBusy(false);
    }
  }

  if (setup) {
    return (
      <div className="auth-form recovery-step">
        <div className="auth-heading">
          <span className="eyebrow">تم إعداد حساب المالك</span>
          <h1>احفظ أكواد الاسترداد</h1>
          <p>أصبح حساب kosay حساب المالك. احتفظ بهذه الأكواد الستة في مكان آمن؛ ستظهر مرة واحدة فقط.</p>
        </div>
        <RecoveryCodeList
          codes={setup.recoveryCodes}
          showConfirm
          confirmLabel="الدخول إلى ماث كويست"
          onConfirm={() => {
            applyMe(setup);
            push('تم إعداد حساب المالك وتسجيل الدخول.', 'success');
            navigate('/');
          }}
        />
      </div>
    );
  }

  return (
    <div className="auth-form">
      <div className="auth-heading">
        <span className="eyebrow">حساب المالك · kosay</span>
        <h1>إعداد حساب المالك</h1>
        <p>أدخل رمز التهيئة الخاص، ثم اختر كلمة مرور جديدة. سيُحافَظ على تقدم حساب kosay الحالي.</p>
      </div>

      {error ? <Alert tone="error">{error}</Alert> : null}

      <form onSubmit={(event) => void submit(event)} noValidate>
        <Field
          label="رمز التهيئة من Render"
          name="bootstrapSecret"
          type="password"
          autoComplete="off"
          spellCheck={false}
          value={secret}
          onChange={(event) => setSecret(event.target.value)}
          maxLength={256}
        />
        <Field
          label="كلمة مرور جديدة لحساب kosay"
          name="password"
          type="password"
          autoComplete="new-password"
          value={password}
          onChange={(event) => setPassword(event.target.value)}
          maxLength={128}
          hint="8 أحرف على الأقل، مع حرف ورقم."
        />
        <Field
          label="تأكيد كلمة المرور"
          name="confirmPassword"
          type="password"
          autoComplete="new-password"
          value={confirmPassword}
          onChange={(event) => setConfirmPassword(event.target.value)}
          maxLength={128}
        />
        <Button type="submit" size="lg" loading={busy} iconRight="shield" className="full-width">
          إعداد حساب المالك
        </Button>
      </form>
    </div>
  );
}
