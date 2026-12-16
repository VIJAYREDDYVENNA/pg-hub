import { router } from 'expo-router';
import { useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { api } from '../../../src/api';
import { useAuth } from '../../../src/auth';
import { money } from '../../../src/format';
import { useLoad } from '../../../src/hooks';
import { HostelPicker, useHostels } from '../../../src/staff';
import { colors } from '../../../src/theme';
import { Async, Card, Detail, Heading, Item, Muted, Screen, Title } from '../../../src/ui';

function Figure({ label, value, color }: { label: string; value: string; color: string }) {
  return (
    <View style={[styles.figure, { borderLeftColor: color }]}>
      <Text style={styles.label}>{label}</Text>
      <Text style={[styles.value, { color }]} numberOfLines={1} adjustsFontSizeToFit>{value}</Text>
    </View>
  );
}

export default function Dashboard() {
  const { user, can } = useAuth();
  const [hostelId, setHostelId] = useState(0);
  const hostels = useHostels();
  const state = useLoad<any>(() => api.dashboardApi.summary(hostelId || undefined), [hostelId], 20000);

  return (
    <Screen refreshing={state.refreshing} onRefresh={state.reload}>
      <Title>{user?.fullName}</Title>
      <HostelPicker hostels={hostels.data} value={hostelId} onChange={setHostelId} dropdownAbove={4} />
      <Item icon="search-outline" title="Search" subtitle="Residents, rooms and bills" onPress={() => router.push('/staff/search')} />
      <Async state={state}>
        {(d) => (
          <>
            {can('PAYMENT_VIEW') && (
              <Card onPress={() => router.push('/staff/money')}>
                <Heading>Money</Heading>
                <View style={styles.row}>
                  <Figure label="Collected today" value={money(d.todayCollections)} color={colors.success} />
                  <Figure label="This month" value={money(d.monthCollections)} color={colors.success} />
                </View>
                <View style={styles.row}>
                  <Figure label={`Due today (${d.dueToday?.count ?? 0})`} value={money(d.dueToday?.amount)} color={colors.primaryDeep} />
                  <Figure label={`Overdue (${d.overdue?.count ?? 0})`} value={money(d.overdue?.amount)} color={colors.danger} />
                </View>
                <Detail label="Total outstanding" value={money(d.totalOutstanding)} />
              </Card>
            )}
            <Card onPress={() => router.push('/staff/hostels')}>
              <Heading>Occupancy</Heading>
              <Detail label="Occupied beds" value={`${d.occupiedBeds} of ${d.totalBeds} (${d.occupancyPercent}%)`} />
              <Detail label="Vacant" value={String(d.vacantBeds)} />
              <Detail label="Leaving in 30 days" value={String(d.vacating30Days)} />
              <Muted>Tap to see rooms and beds</Muted>
            </Card>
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

const styles = StyleSheet.create({
  row: { flexDirection: 'row', gap: 8, marginTop: 8 },
  figure: { flex: 1, borderLeftWidth: 4, paddingLeft: 8, paddingVertical: 4 },
  label: { fontSize: 12, color: colors.muted },
  value: { fontSize: 20, fontWeight: '700' },
});
