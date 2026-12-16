import NetInfo from '@react-native-community/netinfo';
import { act, render, screen } from '@testing-library/react-native';
import { Async, OfflineBanner } from '../src/ui';
import { Text } from 'react-native';

jest.mock('../src/api', () => ({ errorMessage: (e: any) => e.message }));

test('warns while offline and clears when the connection returns', async () => {
  let tell: (state: { isConnected: boolean }) => void = () => {};
  (NetInfo.addEventListener as jest.Mock).mockImplementation((listener) => {
    tell = listener;
    return () => {};
  });
  await render(<OfflineBanner />);
  expect(screen.queryByText(/You are offline/)).toBeNull();
  await act(async () => tell({ isConnected: false }));
  expect(screen.getByText(/You are offline/)).toBeTruthy();
  await act(async () => tell({ isConnected: true }));
  expect(screen.queryByText(/You are offline/)).toBeNull();
});

test('keeps what was loaded when a later reload fails', async () => {
  const state = { data: 'the bill', error: new Error('Network error'), loading: false, reload: jest.fn() };
  await render(<Async state={state}>{(d) => <Text>{d}</Text>}</Async>);
  expect(screen.getByText('the bill')).toBeTruthy();
  expect(screen.getByText('Network error')).toBeTruthy();
});
