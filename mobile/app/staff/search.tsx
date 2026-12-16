import { router } from 'expo-router';
import { useState } from 'react';
import { api } from '../../src/api';
import { useSubmit } from '../../src/form';
import { Button, Empty, Field, Item, Note, Screen } from '../../src/ui';

export default function Search() {
  const [q, setQ] = useState('');
  const [hits, setHits] = useState<any[] | null>(null);
  const { busy, error, run } = useSubmit();
  const search = () => q.trim().length >= 2 && run(async () => setHits(await api.dashboardApi.search(q.trim())));

  const open = (hit: any) => {
    const type = String(hit.type).toUpperCase();
    if (type === 'RESIDENT') router.push(`/staff/residents/${hit.id}`);
    else if (type === 'INVOICE') router.push(`/staff/invoice/${hit.id}`);
    else if (type === 'PAYMENT') router.push(`/staff/payment/${hit.id}`);
    else router.push('/staff/hostels');
  };

  return (
    <Screen>
      <Field label="Search" value={q} onChangeText={setQ} autoFocus returnKeyType="search" onSubmitEditing={search}
        help="At least two letters or digits." />
      <Button title="Search" icon="search" loading={busy} disabled={q.trim().length < 2} onPress={search} />
      {!!error && <Note kind="danger">{error}</Note>}
      {hits?.map((h) => <Item key={`${h.type}-${h.id}`} title={h.title} subtitle={h.subtitle} onPress={() => open(h)} />)}
      {hits?.length === 0 && <Empty title="Nothing found" />}
    </Screen>
  );
}
