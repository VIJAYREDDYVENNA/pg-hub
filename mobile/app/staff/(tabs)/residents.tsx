import { router } from 'expo-router';
import { useState } from 'react';
import { View } from 'react-native';
import { api } from '../../../src/api';
import { useAuth } from '../../../src/auth';
import { money } from '../../../src/format';
import { usePaged } from '../../../src/hooks';
import { Button, Empty, Field, Item, PagedList } from '../../../src/ui';

export default function Residents() {
  const { can } = useAuth();
  const [q, setQ] = useState('');
  const list = usePaged((p) => api.residentApi.list({ ...p, q: q.trim() }), [q]);

  return (
    <PagedList<any> list={list}
      header={(
        <View style={{ gap: 12 }}>
          <Field label="Search by name or mobile" value={q} onChangeText={setQ} autoCorrect={false} />
          {can('RESIDENT_MANAGE') && (
            <Button title="Add resident" icon="person-add-outline" onPress={() => router.push('/staff/resident-form')} />
          )}
        </View>
      )}
      empty={<Empty icon="people-outline" title="No residents found" />}
      render={(r) => (
        <Item icon="person-outline" title={r.fullName} onPress={() => router.push(`/staff/residents/${r.id}`)}
          right={can('RESIDENT_MANAGE') && !r.admissionDate && r.status !== 'CHECKED_OUT' && r.status !== 'INACTIVE'
            ? <Button variant="link" title="Admit" onPress={() => router.push(`/staff/admit?residentId=${r.id}`)} />
            : undefined}
          subtitle={[r.roomNumber ? `Room ${r.roomNumber} / ${r.bedLabel}` : 'No bed', r.hostelName,
            Number(r.outstandingAmount) > 0 && `${money(r.outstandingAmount)} due`].filter(Boolean).join(' · ')} />
      )} />
  );
}
