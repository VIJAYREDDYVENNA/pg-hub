import { render, screen } from '@testing-library/react-native';
import { can as mockCan } from '@hostelhub/shared/permissions';
import { Text } from 'react-native';
import More from '../app/staff/(tabs)/more';
import { Guard } from '../src/staff';

let mockUser: any;

jest.mock('expo-router', () => ({ router: { push: jest.fn() }, useFocusEffect: jest.fn() }));
jest.mock('../src/api', () => ({ api: {}, errorMessage: (e: any) => e.message }));
jest.mock('../src/auth', () => ({
  useAuth: () => ({ user: mockUser, signOut: jest.fn(), can: (p: string) => mockCan(mockUser, p) }),
}));

test('an owner is offered every area', async () => {
  mockUser = { roles: ['OWNER'] };
  await render(<More />);
  for (const name of ['Hostels', 'Enquiries', 'Leaving requests', 'Maintenance']) {
    expect(screen.getByText(name)).toBeTruthy();
  }
});

test('a manager sees only what they were given, and is sent to the web app for the rest', async () => {
  mockUser = { roles: ['MANAGER'], permissions: ['MAINTENANCE_MANAGE'] };
  await render(<More />);
  expect(screen.getByText('Maintenance')).toBeTruthy();
  expect(screen.queryByText('Enquiries')).toBeNull();
  expect(screen.queryByText('Leaving requests')).toBeNull();
  expect(screen.getByText('Use the web app for')).toBeTruthy();
});

test('a screen reached without the permission shows nothing of its content', async () => {
  mockUser = { roles: ['MANAGER'], permissions: [] };
  await render(<Guard permission="PAYMENT_VIEW"><Text>secret money</Text></Guard>);
  expect(screen.queryByText('secret money')).toBeNull();
  expect(screen.getByText('Not available to you')).toBeTruthy();
});
