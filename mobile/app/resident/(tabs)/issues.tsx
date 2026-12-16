import { MAINTENANCE_STATUS } from '@hostelhub/shared/status';
import { router } from 'expo-router';
import { api } from '../../../src/api';
import { useAuth } from '../../../src/auth';
import { dateTime } from '../../../src/format';
import { usePaged } from '../../../src/hooks';
import { Badge, Button, Empty, Item, PagedList } from '../../../src/ui';

export default function Issues() {
  const { user } = useAuth();
  const list = usePaged((p) => api.residentPortalApi.complaintsPage(p));

  return (
    <PagedList<any> list={list}
      header={user?.readOnly ? undefined : (
        <Button title="Report an issue" icon="add" onPress={() => router.push('/resident/new-complaint')} />
      )}
      empty={<Empty icon="construct-outline" title="Nothing reported"
        message="If something in your room needs fixing, let the hostel know here." />}
      render={(c) => (
        <Item icon="construct-outline" title={c.title}
          subtitle={`${c.category ? `${c.category} · ` : ''}${dateTime(c.createdAt)}`}
          right={<Badge value={c.status} map={MAINTENANCE_STATUS} />}
          onPress={() => router.push({ pathname: '/resident/complaint/[id]', params: { id: String(c.id) } })} />
      )} />
  );
}
