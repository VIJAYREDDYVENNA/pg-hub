import { Stack } from 'expo-router';
import { colors } from '../../src/theme';

const titles: Record<string, string> = {
  'hostels/index': 'Hostels', 'hostels/[id]': 'Rooms and beds', 'residents/[id]': 'Resident',
  'resident-form': 'Resident details', admit: 'Admit to a bed', 'invoice/[id]': 'Bill', collect: 'Collect payment',
  'payment/[id]': 'Payment', 'enquiries/index': 'Enquiries', 'enquiries/form': 'Enquiry', vacate: 'Leaving requests',
  'maintenance/index': 'Maintenance', 'maintenance/[id]': 'Request', 'maintenance/new': 'New request',
  notifications: 'Notifications', verify: 'Screenshots to verify', 'extra-charges': 'Extra charges', announcements: 'Announcements', profile: 'My account', search: 'Search',
};

export default function StaffLayout() {
  return (
    <Stack screenOptions={{ headerTintColor: colors.primaryDeep, headerTitleStyle: { color: colors.text },
      contentStyle: { backgroundColor: colors.bg } }}>
      <Stack.Screen name="(tabs)" options={{ headerShown: false, title: 'Home' }} />
      {Object.entries(titles).map(([name, title]) => <Stack.Screen key={name} name={name} options={{ title }} />)}
    </Stack>
  );
}
