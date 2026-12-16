import { useAuth } from '../../src/auth';
import { Button, Screen, Title } from '../../src/ui';

export default function Home() {
  const { user, signOut } = useAuth();
  return (
    <Screen>
      <Title>{user?.fullName}</Title>
      <Button title="Sign out" variant="outline" onPress={signOut} />
    </Screen>
  );
}
