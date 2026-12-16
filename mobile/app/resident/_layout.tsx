import { Stack } from 'expo-router';
import { usePushRegistration } from '../../src/push';
import { colors } from '../../src/theme';

export default function ResidentLayout() {
  usePushRegistration();
  return (
    <Stack screenOptions={{ headerTintColor: colors.primaryDeep, headerTitleStyle: { color: colors.text },
      contentStyle: { backgroundColor: colors.bg } }}>
      <Stack.Screen name="(tabs)" options={{ headerShown: false, title: 'Home' }} />
      <Stack.Screen name="invoice/[id]" options={{ title: 'Bill' }} />
      <Stack.Screen name="complaint/[id]" options={{ title: 'Issue' }} />
      <Stack.Screen name="new-complaint" options={{ title: 'Report an issue' }} />
      <Stack.Screen name="notifications" options={{ title: 'Notifications' }} />
      <Stack.Screen name="notices" options={{ title: 'Notices' }} />
      <Stack.Screen name="stay" options={{ title: 'My stay' }} />
      <Stack.Screen name="edit-profile" options={{ title: 'Edit your details' }} />
      <Stack.Screen name="password" options={{ title: 'Password' }} />
      <Stack.Screen name="leave" options={{ title: 'Give notice' }} />
    </Stack>
  );
}
