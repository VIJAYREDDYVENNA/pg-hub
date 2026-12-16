import { check, PASSWORD_RULE } from '@hostelhub/shared/validation';
import { router } from 'expo-router';
import { useState } from 'react';
import { api, errorMessage } from '../../src/api';
import { useAuth } from '../../src/auth';
import { useLoad } from '../../src/hooks';
import { Async, Button, Field, Muted, Note, notify, Screen } from '../../src/ui';

export default function Password() {
  const { user } = useAuth();
  const state = useLoad<any>(() => api.residentPortalApi.passwordState());
  const [currentPassword, setCurrent] = useState('');
  const [newPassword, setNew] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  const submit = async (has: boolean) => {
    const invalid = (has && !currentPassword && 'Enter your current password') || check(newPassword, PASSWORD_RULE);
    if (invalid) {
      setError(invalid);
      return;
    }
    setBusy(true);
    setError('');
    try {
      await api.residentPortalApi.setPassword({ currentPassword: has ? currentPassword : null, newPassword });
      router.back();
      notify(has ? 'Your password has been changed.' : 'Password set. You can now sign in with it.');
    } catch (e) {
      setError(errorMessage(e));
      setBusy(false);
    }
  };

  return (
    <Screen>
      {user?.readOnly ? <Note>Your stay has ended, so the password cannot be changed.</Note> : (
        <Async state={state}>
          {(data) => (
            <>
              <Muted>
                {data.set ? 'You can sign in with your mobile number and password. A one-time code still works too.'
                  : 'Set a password to sign in without waiting for a code. You can always use a code instead.'}
              </Muted>
              {!!error && <Note kind="danger">{error}</Note>}
              {data.set && (
                <Field label="Current password" value={currentPassword} onChangeText={setCurrent} secureTextEntry />
              )}
              <Field label="New password" value={newPassword} onChangeText={setNew} secureTextEntry
                help="At least 8 characters, including a letter and a number." />
              <Button title={data.set ? 'Change password' : 'Set password'} loading={busy} onPress={() => submit(data.set)} />
            </>
          )}
        </Async>
      )}
    </Screen>
  );
}
