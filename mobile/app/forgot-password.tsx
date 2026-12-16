import { useState } from 'react';
import { api, errorMessage } from '../src/api';
import { Button, Field, Muted, Note, Screen } from '../src/ui';

export default function ForgotPassword() {
  const [email, setEmail] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [sent, setSent] = useState('');

  const submit = async () => {
    if (!/\S+@\S+\.\S+/.test(email)) {
      setError('Enter a valid email');
      return;
    }
    setBusy(true);
    setError('');
    try {
      setSent((await api.authApi.forgotPassword(email.trim())).message);
    } catch (e) {
      setError(errorMessage(e));
    } finally {
      setBusy(false);
    }
  };

  return (
    <Screen>
      <Muted>
        Staff accounts only. The reset link opens in your browser. Residents can sign in with a one-time code instead.
      </Muted>
      {!!sent && <Note kind="success">{sent}</Note>}
      <Field label="Email address" value={email} onChangeText={setEmail} error={error} autoCapitalize="none"
        keyboardType="email-address" autoComplete="email" />
      <Button title="Send reset link" loading={busy} onPress={submit} />
    </Screen>
  );
}
