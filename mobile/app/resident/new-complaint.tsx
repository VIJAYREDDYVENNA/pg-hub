import { COMPLAINT_CATEGORIES } from '@hostelhub/shared/constants';
import { router } from 'expo-router';
import { useState } from 'react';
import { api, errorMessage } from '../../src/api';
import { Button, Choice, Field, Muted, Note, notify, Screen } from '../../src/ui';

const categories = COMPLAINT_CATEGORIES.map((c) => ({ value: c, label: c }));
const urgency = [{ value: 'LOW', label: 'Can wait' }, { value: 'MEDIUM', label: 'Normal' }, { value: 'HIGH', label: 'Urgent' }];

export default function NewComplaint() {
  const [title, setTitle] = useState('');
  const [category, setCategory] = useState('');
  const [priority, setPriority] = useState('MEDIUM');
  const [description, setDescription] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [missing, setMissing] = useState('');

  const submit = async () => {
    if (!title.trim()) {
      setMissing('Please describe the problem briefly');
      return;
    }
    setBusy(true);
    setError('');
    try {
      await api.residentPortalApi.raiseComplaint({ title: title.trim(), category, priority, description });
      router.back();
      notify('Reported', 'The hostel has been told.');
    } catch (e) {
      setError(errorMessage(e));
      setBusy(false);
    }
  };

  return (
    <Screen>
      {!!error && <Note kind="danger">{error}</Note>}
      <Field label="What is wrong?" value={title} onChangeText={setTitle} maxLength={150} error={missing} />
      <Choice label="Category" options={categories} value={category} onChange={setCategory} />
      <Choice label="How urgent is it?" options={urgency} value={priority} onChange={setPriority} />
      <Field label="More detail (optional)" value={description} onChangeText={setDescription} multiline maxLength={2000} />
      <Muted>The room and bed are taken from your stay, so there is nothing to pick here.</Muted>
      <Button title="Report it" loading={busy} onPress={submit} />
    </Screen>
  );
}
