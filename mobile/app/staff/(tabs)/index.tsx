import { router } from 'expo-router';
import { useState } from 'react';
import { api } from '../../../src/api';
import { useAuth } from '../../../src/auth';
import { money } from '../../../src/format';
import { useLoad } from '../../../src/hooks';
import { HostelPicker, useHostels } from '../../../src/staff';
import { Async, Card, Detail, Heading, Item, Muted, Screen, Title } from '../../../src/ui';

export default function Dashboard() {
  const { user, can } = useAuth();
  const [hostelId, setHostelId] = useState(0);
  const hostels = useHostels();
  const state = useLoad<any>(() => api.dashboardApi.summary(hostelId || undefined), [hostelId]);

  return (
    <Screen refreshing={state.refreshing} onRefresh={state.reload}>
      <Title>{user?.fullName}</Title>
      <HostelPicker hostels={hostels.data} value={hostelId} onChange={setHostelId} dropdownAbove={4} />
      <Item icon="search-outline" title="Search" subtitle="Residents, rooms and bills" onPress={() => router.push('/staff/search')} />
      <Async state={state}>
        {(d) => (
          <>
            <Card onPress={() => router.push('/staff/hostels')}>
              <Heading>Occupancy</Heading>
              <Detail label="Occupied beds" value={`${d.occupiedBeds} of ${d.totalBeds} (${d.occupancyPercent}%)`} />
              <Detail label="Vacant" value={String(d.vacantBeds)} />
              <Detail label="Leaving in 30 days" value={String(d.vacating30Days)} />
              <Muted>Tap to see rooms and beds</Muted>
            </Card>
            {can('PAYMENT_VIEW') && (
              <Card onPress={() => router.push('/staff/money')}>
                <Heading>Money</Heading>
                <Detail label="Collected today" value={money(d.todayCollections)} />
                <Detail label="Collected this month" value={money(d.monthCollections)} />
                <Detail label="Due today" value={`${money(d.dueToday?.amount)} (${d.dueToday?.count ?? 0})`} />
                <Detail label="Overdue" value={`${money(d.overdue?.amount)} (${d.overdue?.count ?? 0})`} />
                <Detail label="Outstanding" value={money(d.totalOutstanding)} />
              </Card>
            )}
            {d.pendingVacateRequests > 0 && can('RESIDENT_VIEW') && (
              <Item icon="exit-outline" title="Leaving requests" subtitle={`${d.pendingVacateRequests} waiting`}
                onPress={() => router.push('/staff/vacate')} />
            )}
          </>
        )}
      </Async>
    </Screen>
  );
}
