import { fireEvent, render, screen, waitFor } from '@testing-library/react-native';
import SignIn from '../app/sign-in';

const mockSignIn = jest.fn();
let mockExpired = false;

jest.mock('expo-router', () => ({ Link: () => null }));
jest.mock('../src/auth', () => ({ useAuth: () => ({ signIn: mockSignIn, expired: mockExpired }) }));
jest.mock('../src/api', () => ({ errorMessage: (e: any) => e.message }));

const fill = async (identifier: string, password: string) => {
  await fireEvent.changeText(screen.getByLabelText('Email address or mobile number'), identifier);
  await fireEvent.changeText(screen.getByLabelText('Password'), password);
  await fireEvent.press(screen.getByRole('button', { name: 'Sign in' }));
};

beforeEach(() => {
  mockSignIn.mockReset();
  mockExpired = false;
});

test('asks for both fields before calling the server', async () => {
  await render(<SignIn />);
  await fill('9876543210', '');
  expect(screen.getByText(/Enter your email address or mobile number, and your password/)).toBeTruthy();
  expect(mockSignIn).not.toHaveBeenCalled();
});

test('signs in with the trimmed identifier', async () => {
  mockSignIn.mockResolvedValue(undefined);
  await render(<SignIn />);
  await fill('  owner@example.com ', 'Secret123');
  expect(mockSignIn).toHaveBeenCalledWith('owner@example.com', 'Secret123');
});

test('shows the server message when sign-in fails', async () => {
  mockSignIn.mockRejectedValue(new Error('Wrong password'));
  await render(<SignIn />);
  await fill('owner@example.com', 'nope');
  await waitFor(() => expect(screen.getByText('Wrong password')).toBeTruthy());
});

test('says when the session expired', async () => {
  mockExpired = true;
  await render(<SignIn />);
  expect(screen.getByText('Your session expired. Please sign in again.')).toBeTruthy();
});
