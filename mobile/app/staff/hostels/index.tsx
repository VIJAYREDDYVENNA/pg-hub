import { router } from 'expo-router';
import { useHostels, Guard } from '../../../src/staff';
import { Async, Empty, Item, Screen } from '../../../src/ui';

export default function Hostels() {
  const state = useHostels();
  return (
    <Guard permission="HOSTEL_VIEW">
      <Screen refreshing={state.refreshing} onRefresh={state.reload}>
        <Async state={state}>
          {(list) => (list.length ? list.map((h) => (
            <Item key={h.id} icon="business-outline" title={h.name} onPress={() => router.push(`/staff/hostels/${h.id}`)}
              subtitle={`${h.city} · ${h.stats?.occupiedBeds ?? 0}/${h.stats?.totalBeds ?? 0} beds occupied`} />
          )) : <Empty title="No hostels" message="Add one in the web app." />)}
        </Async>
      </Screen>
    </Guard>
  );
}
