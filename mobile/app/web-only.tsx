import { View } from 'react-native';
import { useAuth } from '../src/auth';
import { Button, Empty, s } from '../src/ui';

export default function WebOnly() {
  const { signOut } = useAuth();
  return (
    <View style={[s.screen, { justifyContent: 'center', padding: 24 }]}>
      <Empty icon="desktop-outline" title="Use the web app"
        message="Platform administration is only available in the HostelHub web app." />
      <Button title="Sign out" onPress={signOut} />
    </View>
  );
}
