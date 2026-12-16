import { check, OPT_PHONE, PASSWORD_RULE } from '@hostelhub/shared/validation';
import { useEffect, useState } from 'react';
import { api, refreshSession } from '../../src/api';
import { useAuth } from '../../src/auth';
import { useSubmit } from '../../src/form';
import { Button, Card, Field, Heading, Muted, Note, notify, Screen } from '../../src/ui';

export default function Profile() {
  const { user, signOut } = useAuth();
  const [fullName, setName] = useState(user?.fullName || '');
  const [phone, setPhone] = useState(user?.phone || '');
  const [current, setCurrent] = useState('');
  const [next, setNext] = useState('');
  const details = useSubmit();
  const password = useSubmit();

  // Calls under /auth/ are not retried by the refresh handling, so get a fresh token first.
  useEffect(() => {
    refreshSession().then(() => api.authApi.me()).then((me: any) => {
      setName(me.fullName || '');
      setPhone(me.phone || '');
    }).catch(() => undefined);
  }, []);

  const save = () => {
    const invalid = check(fullName, { required: 'Enter your name' }) || check(phone, { pattern: OPT_PHONE });
    if (invalid) {
      details.setError(invalid);
      return;
    }
    details.run(async () => {
      await refreshSession();
      await api.authApi.updateProfile({ fullName: fullName.trim(), phone: phone.trim() });
      notify('Saved');
    });
  };

  const change = () => {
    const invalid = check(current, { required: 'Enter your current password' }) || check(next, PASSWORD_RULE);
    if (invalid) {
      password.setError(invalid);
      return;
    }
    password.run(async () => {
      await refreshSession();
      await api.authApi.changePassword(current, next);
      notify('Password changed', 'Sign in again with the new password.');
      await signOut();
    });
  };

  return (
    <Screen>
      <Muted>{user?.email}</Muted>
      <Card>
        <Heading>Your details</Heading>
        <Field label="Full name" value={fullName} onChangeText={setName} />
        <Field label="Phone" value={phone} onChangeText={setPhone} keyboardType="phone-pad" />
        {!!details.error && <Note kind="danger">{details.error}</Note>}
        <Button title="Save" loading={details.busy} onPress={save} />
      </Card>
      <Card>
        <Heading>Change password</Heading>
        <Field label="Current password" value={current} onChangeText={setCurrent} secureTextEntry />
        <Field label="New password" value={next} onChangeText={setNext} secureTextEntry
          help="At least 8 characters, including a letter and a number." />
        {!!password.error && <Note kind="danger">{password.error}</Note>}
        <Button title="Change password" loading={password.busy} onPress={change} />
      </Card>
    </Screen>
  );
}
