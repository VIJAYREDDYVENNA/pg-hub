import { MAINTENANCE_STATUS, PRIORITY } from '@hostelhub/shared/status';
import { useLocalSearchParams } from 'expo-router';
import { api } from '../../../src/api';
import { dateTime } from '../../../src/format';
import { useLoad } from '../../../src/hooks';
import { Async, Badge, Body, Card, Detail, Heading, Note, Screen } from '../../../src/ui';

export default function Complaint() {
  const id = Number(useLocalSearchParams<{ id: string }>().id);
  const state = useLoad<any>(() => api.residentPortalApi.complaint(id), [id]);

  return (
    <Screen refreshing={state.refreshing} onRefresh={state.reload}>
      <Async state={state}>
        {(c) => (
          <Card>
            <Heading>{c.title}</Heading>
            <Badge value={c.status} map={MAINTENANCE_STATUS} />
            <Detail label="Category" value={c.category} />
            <Detail label="Urgency" value={PRIORITY[c.priority as keyof typeof PRIORITY]?.label} />
            <Detail label="Reported" value={dateTime(c.createdAt)} />
            <Detail label="Room" value={c.roomNumber} />
            {!!c.description && <Body>{c.description}</Body>}
            {!!c.resolutionNotes && <Note kind="success">Update from the hostel: {c.resolutionNotes}</Note>}
          </Card>
        )}
      </Async>
    </Screen>
  );
}
