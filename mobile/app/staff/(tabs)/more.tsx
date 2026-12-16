import { router } from 'expo-router';
import { useAuth } from '../../../src/auth';
import { Button, Card, confirm, Heading, Item, Muted, Screen } from '../../../src/ui';

const WEB_ONLY = 'Expenses, staff and managers, settings, editing hostels and rooms, the floor designer, reservations, '
  + 'bulk WhatsApp messages and platform administration.';

export default function More() {
  const { can, signOut } = useAuth();
  return (
    <Screen>
      <Item icon="business-outline" title="Hostels" subtitle="Rooms and beds" onPress={() => router.push('/staff/hostels')} />
      {can('ENQUIRY_MANAGE') && <Item icon="chatbubbles-outline" title="Enquiries" onPress={() => router.push('/staff/enquiries')} />}
      {can('RESIDENT_VIEW') && <Item icon="exit-outline" title="Leaving requests" onPress={() => router.push('/staff/vacate')} />}
      {can('MAINTENANCE_MANAGE') && <Item icon="construct-outline" title="Maintenance" onPress={() => router.push('/staff/maintenance')} />}
      <Item icon="notifications-outline" title="Notifications" onPress={() => router.push('/staff/notifications')} />
      <Item icon="megaphone-outline" title="Announcements" onPress={() => router.push('/staff/announcements')} />
      <Item icon="person-outline" title="My account" subtitle="Profile and password" onPress={() => router.push('/staff/profile')} />
      <Card>
        <Heading>Use the web app for</Heading>
        <Muted>{WEB_ONLY}</Muted>
      </Card>
      <Button variant="outline" title="Sign out" icon="log-out-outline"
        onPress={() => confirm('Sign out?', 'You will need to sign in again.', 'Sign out', signOut)} />
    </Screen>
  );
}
