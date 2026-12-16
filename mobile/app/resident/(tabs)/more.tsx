import { router } from 'expo-router';
import { useAuth } from '../../../src/auth';
import { Button, confirm, Item, Muted, Screen, Title } from '../../../src/ui';

export default function More() {
  const { user, signOut } = useAuth();
  return (
    <Screen>
      <Title>{user?.fullName}</Title>
      <Muted>{user?.mobile}</Muted>
      <Item icon="bed-outline" title="My stay" subtitle="Your details and leaving" onPress={() => router.push('/resident/stay')} />
      <Item icon="notifications-outline" title="Notifications" subtitle="Bills, stay and notices" onPress={() => router.push('/resident/notifications')} />
      <Item icon="megaphone-outline" title="Notices" subtitle="From your hostel" onPress={() => router.push('/resident/notices')} />
      <Item icon="key-outline" title="Password" subtitle="Set or change it" onPress={() => router.push('/resident/password')} />
      <Button variant="outline" title="Sign out" icon="log-out-outline"
        onPress={() => confirm('Sign out?', 'You will need to sign in again.', 'Sign out', signOut)} />
    </Screen>
  );
}
