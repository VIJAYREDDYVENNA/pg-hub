import { MAINTENANCE_STATUS } from '@hostelhub/shared/status';
import { router } from 'expo-router';
import { api } from '../../../src/api';
import { usePaged } from '../../../src/hooks';
import { Guard } from '../../../src/staff';
import { Badge, Button, Empty, Item, PagedList } from '../../../src/ui';

export default function Maintenance() {
  const list = usePaged((p) => api.maintenanceApi.list(p));
  return (
    <Guard permission="MAINTENANCE_MANAGE">
      <PagedList<any> list={list}
        header={<Button title="New request" icon="add" onPress={() => router.push('/staff/maintenance/new')} />}
        empty={<Empty icon="construct-outline" title="No maintenance requests" />}
        render={(m) => (
          <Item title={m.title} right={<Badge value={m.status} map={MAINTENANCE_STATUS} />}
            subtitle={[m.hostelName, m.roomNumber && `Room ${m.roomNumber}`, m.priority].filter(Boolean).join(' · ')}
            onPress={() => router.push(`/staff/maintenance/${m.id}`)} />
        )} />
    </Guard>
  );
}
