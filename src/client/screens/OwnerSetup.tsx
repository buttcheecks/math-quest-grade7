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
      setError('Enter the setup secret configured in Render.');
      return;
    }
    if (password.length < 8 || !/\p{L}/u.test(password) || !/\d/.test(password)) {
      setError('Use at least 8 characters, including at least one letter and one number.');
      return;
    }
    if (password !== confirmPassword) {
      setError('The passwords do not match.');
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
          <span className="eyebrow">Owner account configured</span>
          <h1>Save your recovery codes</h1>
          <p>The kosay account is now the owner account. Store these six recovery codes somewhere safe; they will only be shown once.</p>
        </div>
        <RecoveryCodeList
          codes={setup.recoveryCodes}
          showConfirm
          confirmLabel="Continue to Math Quest"
          onConfirm={() => {
            applyMe(setup);
            push('Owner account configured and signed in.', 'success');
            navigate('/');
          }}
        />
      </div>
    );
  }

  return (
    <div className="auth-form">
      <div className="auth-heading">
        <span className="eyebrow">Owner account · kosay</span>
        <h1>Set up the owner account</h1>
        <p>Enter the private setup secret and choose a new password. Existing kosay account progress will be preserved.</p>
      </div>

      {error ? <Alert tone="error">{error}</Alert> : null}

      <form onSubmit={(event) => void submit(event)} noValidate>
        <Field
          label="Render setup secret"
          name="bootstrapSecret"
          type="password"
          autoComplete="off"
          spellCheck={false}
          value={secret}
          onChange={(event) => setSecret(event.target.value)}
          maxLength={256}
        />
        <Field
          label="New password for kosay"
          name="password"
          type="password"
          autoComplete="new-password"
          value={password}
          onChange={(event) => setPassword(event.target.value)}
          maxLength={128}
          hint="At least 8 characters, including a letter and a number."
        />
        <Field
          label="Confirm password"
          name="confirmPassword"
          type="password"
          autoComplete="new-password"
          value={confirmPassword}
          onChange={(event) => setConfirmPassword(event.target.value)}
          maxLength={128}
        />
        <Button type="submit" size="lg" loading={busy} iconRight="shield" className="full-width">
          Set up owner account
        </Button>
      </form>
    </div>
  );
}
