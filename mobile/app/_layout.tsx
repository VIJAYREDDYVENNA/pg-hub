import { Stack } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import { View } from 'react-native';
import { AuthProvider, useAuth } from '../src/auth';
import { API_URL } from '../src/config';
import { colors } from '../src/theme';
import { Button, Empty, Loading, s } from '../src/ui';

function Routes() {
  const { status, offlineReason, restore, isResident, isSuperAdmin, signOut } = useAuth();

  if (status === 'loading') return <View style={[s.screen, { justifyContent: 'center' }]}><Loading /></View>;
  if (status === 'offline') {
    return (
      <View style={[s.screen, { justifyContent: 'center', padding: 24, gap: 12 }]}>
        <Empty icon="cloud-offline-outline" title="Cannot reach HostelHub" message={`${offlineReason}\n${API_URL}`} />
        <Button title="Try again" icon="refresh" onPress={restore} />
        <Button variant="link" title="Sign out" onPress={signOut} />
      </View>
    );
  }

  const signedIn = status === 'signedIn';
  return (
    <Stack screenOptions={{ headerShown: false, contentStyle: { backgroundColor: colors.bg } }}>
      <Stack.Screen name="index" />
      <Stack.Protected guard={!signedIn}>
        <Stack.Screen name="sign-in" />
        <Stack.Screen name="code" options={{ headerShown: true, title: 'Sign in with a code' }} />
        <Stack.Screen name="forgot-password" options={{ headerShown: true, title: 'Forgot password' }} />
      </Stack.Protected>
      <Stack.Protected guard={signedIn && isResident}>
        <Stack.Screen name="resident" />
      </Stack.Protected>
      <Stack.Protected guard={signedIn && !isResident && !isSuperAdmin}>
        <Stack.Screen name="staff" />
      </Stack.Protected>
      <Stack.Protected guard={signedIn && isSuperAdmin}>
        <Stack.Screen name="web-only" />
      </Stack.Protected>
    </Stack>
  );
}

export default function RootLayout() {
  return (
    <AuthProvider>
      <StatusBar style="dark" />
      <Routes />
    </AuthProvider>
  );
}
