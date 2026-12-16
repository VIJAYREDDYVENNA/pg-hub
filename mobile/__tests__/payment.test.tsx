import { fireEvent, render, screen, waitFor } from '@testing-library/react-native';
import { Alert } from 'react-native';
import { PayPanel } from '../src/pay';

jest.mock('../src/api', () => ({ errorMessage: (e: any) => e.message }));
jest.mock('../src/config', () => ({ API_URL: 'http://test' }));

const gateway = { mode: 'SIMULATED', minPartialAmount: 100, partialPayments: true };

const payApi = (status: string) => ({
  createOrder: jest.fn().mockResolvedValue({ attemptId: 7, checkout: { provider: 'mock', orderId: 'order_1' } }),
  confirm: jest.fn().mockResolvedValue({ id: 7, status, amount: 500, receiptNumber: 'RCP-1' }),
  refresh: jest.fn(),
});

const pay = async (api: ReturnType<typeof payApi>, outcome: string) => {
  await render(<PayPanel api={api} balance={500} gateway={gateway} onChanged={jest.fn()} />);
  await fireEvent.press(screen.getByRole('button', { name: /^Pay ₹500/ }));
  await fireEvent.press(await screen.findByRole('button', { name: outcome }));
};

beforeEach(() => jest.spyOn(Alert, 'alert').mockImplementation(() => {}));

test('reports success only after the server confirms it', async () => {
  const api = payApi('SUCCEEDED');
  await pay(api, 'Payment succeeds');
  await waitFor(() => expect(screen.getByText(/Payment received.*RCP-1/)).toBeTruthy());
  expect(api.createOrder).toHaveBeenCalledWith(500);
  expect(api.confirm).toHaveBeenCalledWith('order_1', expect.objectContaining({ mock_outcome: 'SUCCESS' }));
});

test('shows a failed payment', async () => {
  await pay(payApi('FAILED'), 'Payment fails');
  await waitFor(() => expect(screen.getByText(/Payment failed/)).toBeTruthy());
});

test('offers to check a pending payment', async () => {
  await pay(payApi('PENDING'), 'Bank is slow (stays pending)');
  await waitFor(() => expect(screen.getByRole('button', { name: 'Check status' })).toBeTruthy());
});

test('does not let a part payment go below the minimum', async () => {
  const api = payApi('SUCCEEDED');
  await render(<PayPanel api={api} balance={500} gateway={gateway} onChanged={jest.fn()} />);
  await fireEvent.press(screen.getByText('Pay part'));
  await fireEvent.changeText(screen.getByLabelText('Amount (₹)'), '50');
  expect(screen.getByRole('button', { name: /^Pay ₹50$/ })).toBeDisabled();
});
