import { router } from 'expo-router';
import { Text, View } from 'react-native';
import { api } from '../../../src/api';
import { useAuth } from '../../../src/auth';
import { date, dateTime, money } from '../../../src/format';
import { useLoad } from '../../../src/hooks';
import { colors, radius } from '../../../src/theme';
import { Async, Button, Card, Detail, Heading, Item, Muted, Note, Screen, Title } from '../../../src/ui';

const greeting = () => {
  const hour = new Date().getHours();
  if (hour < 12) return 'Good morning';
  return hour < 17 ? 'Good afternoon' : 'Good evening';
};

export default function ResidentHome() {
  const { user } = useAuth();
  const state = useLoad<any>(() => api.residentPortalApi.dashboard(), [], 20000);
  const unread = useLoad<any>(() => api.residentPortalApi.unreadNotifications());
  const first = String(user?.fullName || '').trim().split(/\s+/)[0];

  return (
    <Screen refreshing={state.refreshing} onRefresh={() => { state.reload(); unread.reload(); }}>
      <Async state={state}>
        {(data) => {
          const owes = Number(data.outstandingBalance) > 0;
          const stay = data.stay;
          return (
            <>
              <Title>{greeting()}{first ? `, ${first}` : ''}</Title>
              <Muted>
                {stay?.hostelName ? `Here is where things stand at ${stay.hostelName}.` : 'Here is where things stand.'}
              </Muted>
              {data.pendingDocumentCount > 0 && (
                <Note kind="warning">
                  The hostel has asked you for {data.pendingDocumentCount} document{data.pendingDocumentCount === 1 ? '' : 's'}.
                </Note>
              )}

              <View style={{ backgroundColor: colors.primary, borderRadius: radius.lg, padding: 18, gap: 6 }}>
                <Text style={{ color: '#FFE2CF' }}>{owes ? 'Outstanding balance' : 'Your balance'}</Text>
                <Text style={{ color: '#fff', fontSize: 32, fontWeight: '800' }}>
                  {money(owes ? data.outstandingBalance : 0)}
                </Text>
                <Text style={{ color: '#fff' }}>
                  {owes ? [data.nextDueDate && `Due by ${date(data.nextDueDate)}`,
                    data.openInvoiceCount > 1 && `Across ${data.openInvoiceCount} bills`].filter(Boolean).join(' · ')
                    : 'Nothing due right now'}
                </Text>
                {owes && !user?.readOnly && (
                  <Button variant="outline" title="Pay now" icon="flash" onPress={() => router.push('/resident/bills')} />
                )}
              </View>

              <Item icon="notifications-outline" title="Notifications" onPress={() => router.push('/resident/notifications')}
                subtitle={unread.data?.count > 0 ? `${unread.data.count} unread` : 'Nothing new'} />
              <Item icon="receipt-outline" title="Bills" onPress={() => router.push('/resident/bills')}
                subtitle={data.openInvoiceCount > 0 ? `${data.openInvoiceCount} unpaid` : 'All settled'} />
              <Item icon="construct-outline" title="Report an issue" onPress={() => router.push('/resident/issues')}
                subtitle={data.openComplaints > 0 ? `${data.openComplaints} open` : 'Nothing open'} />
              <Item icon="folder-open-outline" title="Documents" onPress={() => router.push('/resident/documents')}
                subtitle={data.pendingDocumentCount > 0 ? `${data.pendingDocumentCount} to send` : 'Nothing to send'} />

              {stay && (
                <Card onPress={() => router.push('/resident/stay')}>
                  <Heading>Your room</Heading>
                  <Detail label="Hostel" value={stay.hostelName} />
                  {!!stay.buildingName && <Detail label="Building" value={stay.buildingName} />}
                  {!!stay.floorName && <Detail label="Floor" value={stay.floorName} />}
                  <Detail label="Room"
                    value={stay.roomNumber ? `${stay.roomNumber}${stay.bedLabel ? ` · Bed ${stay.bedLabel}` : ''}` : 'Room not assigned'} />
                  <Detail label="Monthly rent" value={money(stay.monthlyRent)} />
                  <Detail label="Staying since" value={date(stay.admissionDate)} />
                  {!!stay.expectedCheckoutDate && <Detail label="Leaving" value={date(stay.expectedCheckoutDate)} />}
                </Card>
              )}

              <Card onPress={() => router.push('/resident/notices')}>
                <Heading>Latest notices</Heading>
                {data.announcements?.length ? data.announcements.slice(0, 3).map((a: any) => (
                  <View key={a.id} style={{ gap: 2 }}>
                    <Text style={{ fontWeight: '600', color: colors.text }}>{a.title}</Text>
                    <Muted>{dateTime(a.createdAt)}</Muted>
                    <Text numberOfLines={2} style={{ color: colors.text }}>{a.body}</Text>
                  </View>
                )) : <Muted>Nothing from your hostel yet.</Muted>}
              </Card>
            </>
          );
        }}
      </Async>
    </Screen>
  );
}
