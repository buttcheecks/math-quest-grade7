import { useState, type FormEvent } from 'react';
import { api, ApiError, errorMessage } from '../api';
import { Icon } from '../icons';
import { Link } from '../router';
import { Alert, Button, Field } from '../components/ui';
import { useLanguage } from '../i18n';

export function RecoverScreen() {
  const { text } = useLanguage();
  const [username, setUsername] = useState('');
  const [recoveryCode, setRecoveryCode] = useState('');
  const [password, setPassword] = useState('');
  const [confirm, setConfirm] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [fields, setFields] = useState<Record<string, string>>({});
  const [done, setDone] = useState(false);

  async function handleSubmit(event: FormEvent) {
    event.preventDefault();
    setError('');
    setFields({});
    if (!username.trim() || !recoveryCode.trim()) {
      setError(text('أدخل اسم المستخدم وأحد أكواد الاسترداد.', 'Enter your username and a recovery code.'));
      return;
    }
    if (password.length < 8) {
      setFields({ newPassword: text('استخدم 8 أحرف على الأقل.', 'Use at least 8 characters.') });
      return;
    }
    if (!/\p{L}/u.test(password) || !/\d/.test(password)) {
      setFields({ newPassword: text('ضمّن حرفًا واحدًا ورقمًا واحدًا على الأقل.', 'Include at least one letter and one number.') });
      return;
    }
    if (password !== confirm) {
      setFields({ confirmPassword: text('كلمتا المرور غير متطابقتين.', 'The passwords do not match.') });
      return;
    }
    setBusy(true);
    try {
      await api('/api/auth/recover', {
        method: 'POST',
        body: { username: username.trim(), recoveryCode, newPassword: password },
      });
      setDone(true);
    } catch (caught) {
      if (caught instanceof ApiError) {
        setError(caught.message);
        setFields(caught.fields ?? {});
      } else {
        setError(errorMessage(caught));
      }
    } finally {
      setBusy(false);
    }
  }

  if (done) {
    return (
      <div className="auth-form">
        <div className="auth-heading">
          <span className="eyebrow">{text('اكتمل الاسترداد', 'Recovery complete')}</span>
          <h1>{text('حسابك آمن', 'Your account is secure')}</h1>
          <p>{text('تم تغيير كلمة المرور وتسجيل الخروج من كل الأجهزة.', 'Your password has been changed and all devices have been signed out.')}</p>
        </div>
        <Alert tone="success" title={text('ماذا بعد؟', 'What next?')}>
          {text('سجّل الدخول بكلمة المرور الجديدة. لا يمكن استخدام كود الاسترداد الذي استخدمته مرة أخرى.', 'Sign in with your new password. The recovery code you used cannot be used again.')}
        </Alert>
        <Link
          className="btn btn-primary btn-lg full-width"
          to={`/login?recovered=1&username=${encodeURIComponent(username.trim())}`}
        >
          {text('المتابعة إلى تسجيل الدخول', 'Continue to sign in')}
          <Icon name="arrow-left" size={18} />
        </Link>
      </div>
    );
  }

  return (
    <div className="auth-form">
      <div className="auth-heading">
        <span className="eyebrow">{text('استرداد الحساب', 'Account recovery')}</span>
        <h1>{text('استخدم كود استرداد', 'Use a recovery code')}</h1>
        <p>
          {text('أدخل اسم المستخدم وأحد الأكواد الستة التي حفظتها عند إنشاء حسابك. يعمل كل كود مرة واحدة فقط.', 'Enter your username and one of the six codes you saved when you created your account. Each code works once.')}
        </p>
      </div>

      {error ? <Alert tone="error">{error}</Alert> : null}

      <form onSubmit={handleSubmit} noValidate>
        <Field
          label={text('اسم المستخدم', 'Username')}
          name="username"
          autoComplete="username"
          autoCapitalize="none"
          spellCheck={false}
          placeholder={text('اسمك المستعار', 'Your nickname')}
          value={username}
          onChange={(event) => setUsername(event.target.value)}
          maxLength={20}
          error={fields.username}
          autoFocus
        />
        <Field
          label={text('كود الاسترداد', 'Recovery code')}
          name="recoveryCode"
          autoComplete="off"
          autoCapitalize="characters"
          spellCheck={false}
          placeholder="MQ-XXXX-XXXX-XXXX"
          value={recoveryCode}
          onChange={(event) => setRecoveryCode(event.target.value.toUpperCase())}
          maxLength={24}
          error={fields.recoveryCode}
          hint={text('الشرطات اختيارية.', 'Hyphens are optional.')}
        />
        <Field
          label={text('كلمة المرور الجديدة', 'New password')}
          name="newPassword"
          type="password"
          autoComplete="new-password"
          placeholder={text('8 أحرف على الأقل', 'At least 8 characters')}
          value={password}
          onChange={(event) => setPassword(event.target.value)}
          maxLength={128}
          error={fields.newPassword}
        />
        <Field
          label={text('تأكيد كلمة المرور الجديدة', 'Confirm new password')}
          name="confirmPassword"
          type="password"
          autoComplete="new-password"
          placeholder={text('اكتبها مرة أخرى', 'Type it again')}
          value={confirm}
          onChange={(event) => setConfirm(event.target.value)}
          maxLength={128}
          error={fields.confirmPassword}
        />
        <Button type="submit" size="lg" loading={busy} icon="key" className="full-width">
          {text('استرداد الحساب', 'Recover account')}
        </Button>
      </form>

      <div className="auth-links">
        <Link to="/login" className="subtle-link">
          <Icon name="arrow-right" size={14} /> {text('العودة إلى تسجيل الدخول', 'Back to sign in')}
        </Link>
      </div>
    </div>
  );
}
