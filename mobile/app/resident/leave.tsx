import { router } from 'expo-router';
import { useState } from 'react';
import { api, errorMessage } from '../../src/api';
import { addDays } from '../../src/format';
import { Button, DateField, Field, Muted, Note, notify, Screen } from '../../src/ui';

export default function Leave() {
  // A month out is the usual notice, so it is the least surprising starting point.
  const [day, setDay] = useState(() => addDays(30));
  const [reason, setReason] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  const submit = async () => {
    setBusy(true);
    setError('');
    try {
      await api.residentPortalApi.giveNotice({ requestedCheckoutDate: day, reason });
      router.back();
      notify('Notice sent', 'The hostel will confirm your last day.');
    } catch (e) {
      setError(errorMessage(e));
      setBusy(false);
    }
  };

  return (
    <Screen>
      {!!error && <Note kind="danger">{error}</Note>}
      <DateField label="Last day you will stay" value={day} onChange={setDay} minimum={addDays(1)} />
      <Field label="Reason (optional)" value={reason} onChangeText={setReason} multiline maxLength={1000} />
      <Muted>This is a request. The hostel will confirm your last day and settle any dues or deposit with you.</Muted>
      <Button title="Send notice" loading={busy} onPress={submit} />
    </Screen>
  );
}
