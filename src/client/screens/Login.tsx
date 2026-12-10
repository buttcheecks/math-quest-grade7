import { useMemo, useState, type FormEvent } from 'react';
import type { MeResponse } from '../../shared/types';
import { api, ApiError, errorMessage } from '../api';
import { useAuth } from '../auth-context';
import { Icon } from '../icons';
import { Link, navigate, useLocation } from '../router';
import { Alert, Button, Field } from '../components/ui';
import { useLanguage } from '../i18n';

export function LoginScreen() {
  const { applyMe } = useAuth();
  const { text } = useLanguage();
  const location = useLocation();
  const query = useMemo(() => new URLSearchParams(location.split('?')[1] ?? ''), [location]);
  const [username, setUsername] = useState(query.get('username') ?? '');
  const [password, setPassword] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [fields, setFields] = useState<Record<string, string>>({});
  const recovered = query.get('recovered') === '1';

  async function handleSubmit(event: FormEvent) {
    event.preventDefault();
    setError('');
    setFields({});
    if (!username.trim() || !password) {
      setError(text('أدخل اسم المستخدم وكلمة المرور.', 'Enter your username and password.'));
      return;
    }
    setBusy(true);
    try {
      const me = await api<MeResponse>('/api/auth/login', {
        method: 'POST',
        body: { username, password },
      });
      applyMe(me);
      navigate('/');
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

  return (
    <div className="auth-form">
      <div className="auth-heading">
        <span className="eyebrow">{text('أهلًا بعودتك', 'Welcome back')}</span>
        <h1>{text('سجّل الدخول إلى ماث كويست', 'Sign in to Math Quest')}</h1>
        <p>{text('سجّل الدخول باسمك المستعار لمواصلة رحلتك.', 'Sign in with your nickname to continue.')}</p>
      </div>

      {recovered ? (
        <Alert tone="success" title={text('تم تحديث كلمة المرور', 'Password updated')}>
          {text('سجّل الدخول بكلمة المرور الجديدة.', 'Sign in with your new password.')}
        </Alert>
      ) : null}
      {error ? <Alert tone="error">{error}</Alert> : null}

      <form onSubmit={handleSubmit} noValidate>
        <Field
          label={text('اسم المستخدم', 'Username')}
          name="username"
          autoComplete="username"
          autoCapitalize="none"
          spellCheck={false}
          placeholder={text('مثال: نجم_السماء', 'For example: Sky_Star')}
          value={username}
          onChange={(event) => setUsername(event.target.value)}
          error={fields.username}
          maxLength={30}
          autoFocus
        />
        <Field
          label={text('كلمة المرور', 'Password')}
          name="password"
          type="password"
          autoComplete="current-password"
          placeholder={text('كلمة مرورك', 'Your password')}
          value={password}
          onChange={(event) => setPassword(event.target.value)}
          error={fields.password}
          maxLength={128}
        />
        <Button type="submit" size="lg" loading={busy} iconRight="arrow-left" className="full-width">
          {text('تسجيل الدخول', 'Sign in')}
        </Button>
      </form>

      <div className="auth-links">
        <span>
          {text('جديد في ماث كويست؟', 'New to Math Quest?')} <Link to="/register">{text('أنشئ حسابًا', 'Create an account')}</Link>
        </span>
        <Link to="/recover" className="subtle-link">
          <Icon name="key" size={14} /> {text('نسيت كلمة المرور؟', 'Forgot your password?')}
        </Link>
        <Link to="/owner-setup" className="subtle-link">
          {text('تهيئة حساب المالك', 'Owner account setup')}
        </Link>
      </div>
    </div>
  );
}
