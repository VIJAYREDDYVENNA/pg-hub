import { Tabs } from 'expo-router/js-tabs';
import { useAuth } from '../../../src/auth';
import { colors } from '../../../src/theme';
import { Icon, IconName } from '../../../src/ui';

const tabs: { name: string; title: string; icon: IconName; permission?: string }[] = [
  { name: 'index', title: 'Dashboard', icon: 'home-outline' },
  { name: 'residents', title: 'Residents', icon: 'people-outline', permission: 'RESIDENT_VIEW' },
  { name: 'money', title: 'Payments', icon: 'receipt-outline', permission: 'PAYMENT_VIEW' },
  { name: 'more', title: 'More', icon: 'menu-outline' },
];

export default function StaffTabs() {
  const { can } = useAuth();
  return (
    <Tabs screenOptions={{ tabBarActiveTintColor: colors.primary, headerTitleStyle: { color: colors.text } }}>
      {tabs.map((t) => (
        <Tabs.Screen key={t.name} name={t.name} options={{
          title: t.title,
          href: t.permission && !can(t.permission) ? null : undefined,
          tabBarIcon: ({ color, size }) => <Icon name={t.icon} color={color as string} size={size} />,
        }} />
      ))}
    </Tabs>
  );
}
