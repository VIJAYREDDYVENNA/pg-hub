import { COMPLAINT_CATEGORIES } from '@hostelhub/shared/constants';
import { PRIORITY } from '@hostelhub/shared/status';
import { router } from 'expo-router';
import { useState } from 'react';
import { api } from '../../../src/api';
import { useSubmit } from '../../../src/form';
import { Guard, HostelPicker, useHostels } from '../../../src/staff';
import { Button, Choice, Field, Note, Screen } from '../../../src/ui';

const PRIORITIES = Object.entries(PRIORITY).map(([value, meta]: [string, any]) => ({ value, label: meta.label }));

export default function NewRequest() {
  const hostels = useHostels();
  const [hostelId, setHostelId] = useState(0);
  const [title, setTitle] = useState('');
  const [description, setDescription] = useState('');
  const [category, setCategory] = useState('');
  const [priority, setPriority] = useState('MEDIUM');
  const { busy, error, setError, run } = useSubmit();

  const save = () => {
    const hostel = hostelId || hostels.data?.[0]?.id;
    if (!title.trim() || !hostel) {
      setError('Enter what needs fixing');
      return;
    }
    run(async () => {
      const made: any = await api.maintenanceApi.create({ hostelId: hostel, title: title.trim(),
        description: description.trim() || null, category: category || null, priority });
      router.replace(`/staff/maintenance/${made.id}`);
    });
  };

  return (
    <Guard permission="MAINTENANCE_MANAGE">
      <Screen>
        <HostelPicker hostels={hostels.data} value={hostelId || hostels.data?.[0]?.id || 0} onChange={setHostelId} all={false} />
        <Field label="What needs fixing" value={title} onChangeText={setTitle} />
        <Field label="Details (optional)" value={description} onChangeText={setDescription} multiline />
        <Choice label="Category" value={category} onChange={setCategory}
          options={COMPLAINT_CATEGORIES.map((c: string) => ({ value: c, label: c }))} />
        <Choice label="Priority" options={PRIORITIES} value={priority} onChange={setPriority} />
        {!!error && <Note kind="danger">{error}</Note>}
        <Button title="Create request" loading={busy} onPress={save} />
      </Screen>
    </Guard>
  );
}
