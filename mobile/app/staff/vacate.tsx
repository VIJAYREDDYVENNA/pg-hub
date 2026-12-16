import { router } from 'expo-router';
import { useState } from 'react';
import { api } from '../../src/api';
import { useAuth } from '../../src/auth';
import { date } from '../../src/format';
import { useLoad } from '../../src/hooks';
import { Guard } from '../../src/staff';
import { Async, Badge, Button, Card, confirm, Detail, Empty, failed, Field, Heading, Note, Screen } from '../../src/ui';

export default function Vacate() {
  const { can } = useAuth();
  const state = useLoad<any[]>(() => api.vacateApi.list());
  const [notes, setNotes] = useState<Record<number, string>>({});

  const decide = (v: any, approve: boolean) => confirm(approve ? 'Approve this request?' : 'Reject this request?',
    `${v.residentName}, leaving ${date(v.requestedCheckoutDate)}.`, approve ? 'Approve' : 'Reject',
    () => (approve ? api.vacateApi.approve : api.vacateApi.reject)(v.id, { notes: notes[v.id] || null })
      .then(state.reload).catch(failed), !approve);

  return (
    <Guard permission="RESIDENT_VIEW">
      <Screen refreshing={state.refreshing} onRefresh={state.reload}>
        <Async state={state}>
          {(list) => (list.length ? list.map((v) => (
            <Card key={v.id}>
              <Heading>{v.residentName}</Heading>
              <Badge value={v.status} />
              <Detail label="Room" value={v.roomNumber ? `${v.roomNumber} · Bed ${v.bedLabel}` : ''} />
              <Detail label="Leaving" value={date(v.approvedCheckoutDate || v.requestedCheckoutDate)} />
              <Detail label="Reason" value={v.reason} />
              {v.shortNotice && <Note kind="warning">{v.noticeDaysGiven} days’ notice; {v.noticePeriodDays} are expected.</Note>}
              <Button variant="link" title="Open resident" onPress={() => router.push(`/staff/residents/${v.residentId}`)} />
              {v.status === 'PENDING' && can('RESIDENT_MANAGE') && (
                <>
                  <Field label="Note to record (optional)" value={notes[v.id] || ''}
                    onChangeText={(t) => setNotes((c) => ({ ...c, [v.id]: t }))} />
                  <Button title="Approve" onPress={() => decide(v, true)} />
                  <Button variant="danger" title="Reject" onPress={() => decide(v, false)} />
                </>
              )}
            </Card>
          )) : <Empty icon="exit-outline" title="No leaving requests" />)}
        </Async>
      </Screen>
    </Guard>
  );
}
