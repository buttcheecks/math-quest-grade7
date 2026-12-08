import { useEffect, useRef, useState, type FormEvent } from 'react';
import type { MeResponse } from '../../shared/types';
import { api, ApiError, errorMessage } from '../api';
import { useAuth } from '../auth-context';
import { Link, navigate } from '../router';
import { RecoveryCodeList } from '../components/RecoveryCodes';
import { Alert, Button, Field } from '../components/ui';
import { useToast } from '../toast';
import { useLanguage } from '../i18n';

type RegisterResponse = MeResponse & { recoveryCodes: string[] };

function passwordChecks(password: string) {
  return [
    password.length >= 8,
    /\p{L}/u.test(password),
    /\d/.test(password),
    password.length >= 12 || /[^\p{L}\p{N}]/u.test(password),
  ];
}

export function RegisterScreen() {
  const { applyMe } = useAuth();
  const { push } = useToast();
  const { text } = useLanguage();
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [confirm, setConfirm] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [fields, setFields] = useState<Record<string, string>>({});
  const [availability, setAvailability] = useState<'idle' | 'checking' | 'available' | 'taken'>('idle');
  const [registration, setRegistration] = useState<RegisterResponse | null>(null);
  const debounce = useRef<ReturnType<typeof setTimeout> | null>(null);

  const checks = passwordChecks(password);
  const score = checks.filter(Boolean).length;

  useEffect(() => {
    if (debounce.current) clearTimeout(debounce.current);
    const value = username.trim();
    if (value.length < 3) {
      setAvailability('idle');
      return;
    }
    setAvailability('checking');
    debounce.current = setTimeout(async () => {
      try {
        const result = await api<{ available: boolean }>(
          `/api/auth/username-available?username=${encodeURIComponent(value)}`,
        );
        setAvailability(result.available ? 'available' : 'taken');
      } catch {
        setAvailability('idle');
      }
    }, 450);
    return () => {
      if (debounce.current) clearTimeout(debounce.current);
    };
  }, [username]);

  async function handleSubmit(event: FormEvent) {
    event.preventDefault();
    setError('');
    setFields({});

    const localFields: Record<string, string> = {};
    if (!/^[\p{L}][\p{L}\p{N}_]{2,19}$/u.test(username.trim())) {
      localFields.username = text('ابدأ بحرف؛ استخدم من 3 إلى 20 حرفًا أو رقمًا أو شرطة سفلية.', 'Start with a letter; use 3–20 letters, numbers, or underscores.');
    }
    if (password.length < 8) localFields.password = text('استخدم 8 أحرف على الأقل.', 'Use at least 8 characters.');
    else if (!/\p{L}/u.test(password) || !/\d/.test(password)) {
      localFields.password = text('ضمّن حرفًا واحدًا ورقمًا واحدًا على الأقل.', 'Include at least one letter and one number.');
    }
    if (password !== confirm) localFields.confirmPassword = text('كلمتا المرور غير متطابقتين.', 'The passwords do not match.');
    if (Object.keys(localFields).length > 0) {
      setFields(localFields);
      return;
    }

    setBusy(true);
    try {
      const result = await api<RegisterResponse>('/api/auth/register', {
        method: 'POST',
        body: { username: username.trim(), password },
      });
      setRegistration(result);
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

  if (registration) {
    return (
      <div className="auth-form recovery-step">
        <div className="auth-heading">
          <span className="eyebrow">{text('تم إنشاء الحساب', 'Account created')}</span>
          <h1>{text('احفظ أكواد الاسترداد', 'Save your recovery codes')}</h1>
          <p>
            {text('أهلًا،', 'Welcome,')} <strong>{registration.user.username}</strong>. {text('احتفظ بهذه الأكواد الستة لمرة واحدة في مكان خاص. فهي السبيل الوحيد للعودة إذا نسيت كلمة المرور.', 'Store these six single-use codes somewhere private. They are the only way to recover your account if you forget your password.')}
          </p>
        </div>
        <RecoveryCodeList
          codes={registration.recoveryCodes}
          showConfirm
          confirmLabel={text('متابعة إلى ماث كويست', 'Continue to Math Quest')}
          onConfirm={() => {
            applyMe(registration);
            push(text(`أهلًا بك في ماث كويست، ${registration.user.username}.`, `Welcome to Math Quest, ${registration.user.username}.`), 'success');
            navigate('/');
          }}
        />
      </div>
    );
  }

  return (
    <div className="auth-form">
      <div className="auth-heading">
        <span className="eyebrow">{text('ابدأ إنشاء حسابك', 'Get started')}</span>
        <h1>{text('أنشئ حسابك', 'Create your account')}</h1>
        <p>{text('اختر اسمًا مستعارًا. لا حاجة إلى بريد إلكتروني أو اسم حقيقي.', 'Choose a nickname. No email address or real name is needed.')}</p>
      </div>

      {error ? <Alert tone="error">{error}</Alert> : null}

      <form onSubmit={handleSubmit} noValidate>
        <Field
          label={text('اسم المستخدم', 'Username')}
          name="username"
          autoComplete="username"
          autoCapitalize="none"
          spellCheck={false}
          placeholder={text('اختر اسمًا مستعارًا', 'Choose a nickname')}
          value={username}
          onChange={(event) => setUsername(event.target.value)}
          maxLength={20}
          error={fields.username}
          hint={
            availability === 'checking'
              ? text('جارٍ التحقق من التوفر…', 'Checking availability…')
              : availability === 'available'
                ? text('اسم المستخدم متاح.', 'Username is available.')
                : availability === 'taken'
                  ? text('اسم المستخدم مأخوذ بالفعل.', 'That username is already taken.')
                  : text('3–20 حرفًا. حروف وأرقام وشرطة سفلية.', '3–20 characters: letters, numbers, and underscores.')
          }
          autoFocus
        />

        <Field
          label={text('كلمة المرور', 'Password')}
          name="password"
          type="password"
          autoComplete="new-password"
          placeholder={text('8 أحرف على الأقل', 'At least 8 characters')}
          value={password}
          onChange={(event) => setPassword(event.target.value)}
          maxLength={128}
          error={fields.password}
        />
        <div className={`strength strength-${score}`} aria-hidden="true">
          {[0, 1, 2, 3].map((index) => (
            <span key={index} className={index < score ? 'is-filled' : ''} />
          ))}
        </div>
        <p className="strength-label">
          {password.length === 0
            ? text('استخدم 8 أحرف أو أكثر تتضمن حرفًا ورقمًا.', 'Use at least 8 characters, including a letter and a number.')
            : score <= 1
              ? text('كلمة مرور ضعيفة', 'Weak password')
              : score === 2
                ? text('كلمة مرور مقبولة', 'Fair password')
                : score === 3
                  ? text('كلمة مرور قوية', 'Strong password')
                  : text('كلمة مرور قوية جدًا', 'Very strong password')}
        </p>

        <Field
          label={text('تأكيد كلمة المرور', 'Confirm password')}
          name="confirmPassword"
          type="password"
          autoComplete="new-password"
          placeholder={text('اكتبها مرة أخرى', 'Type it again')}
          value={confirm}
          onChange={(event) => setConfirm(event.target.value)}
          maxLength={128}
          error={fields.confirmPassword}
        />

        <Button type="submit" size="lg" loading={busy} iconRight="arrow-left" className="full-width">
          {text('إنشاء حساب', 'Create account')}
        </Button>
      </form>

      <div className="auth-links">
        <span>
          {text('لديك حساب بالفعل؟', 'Already have an account?')} <Link to="/login">{text('تسجيل الدخول', 'Sign in')}</Link>
        </span>
      </div>
    </div>
  );
}
