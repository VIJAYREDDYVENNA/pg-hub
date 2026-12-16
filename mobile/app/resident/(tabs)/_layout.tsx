import { Tabs } from 'expo-router/js-tabs';
import { colors } from '../../../src/theme';
import { Icon, IconName } from '../../../src/ui';

const tabs: { name: string; title: string; icon: IconName }[] = [
  { name: 'index', title: 'Home', icon: 'home-outline' },
  { name: 'bills', title: 'Bills', icon: 'receipt-outline' },
  { name: 'issues', title: 'Issues', icon: 'construct-outline' },
  { name: 'documents', title: 'Documents', icon: 'folder-open-outline' },
  { name: 'more', title: 'More', icon: 'menu-outline' },
];

export default function ResidentTabs() {
  return (
    <Tabs screenOptions={{ tabBarActiveTintColor: colors.primary, headerTitleStyle: { color: colors.text } }}>
      {tabs.map((t) => (
        <Tabs.Screen key={t.name} name={t.name} options={{
          title: t.title,
          tabBarIcon: ({ color, size }) => <Icon name={t.icon} color={color as string} size={size} />,
        }} />
      ))}
    </Tabs>
  );
}
