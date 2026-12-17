import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import AdmitModal from './AdmitModal';
import { ToastProvider } from '../../context/ToastContext';
import { admissionApi, residentApi, roomApi } from '../../services/endpoints';

jest.mock('../../services/endpoints', () => ({
  admissionApi: { admit: jest.fn() },
  residentApi: { list: jest.fn() },
  roomApi: { list: jest.fn() },
}));
jest.mock('../../context/AuthContext', () => ({ useAuth: () => ({ can: () => true }) }));
jest.mock('../common/HostelFilter', () => ({
  __esModule: true,
  default: ({ id }) => <select id={id} aria-label="Hostel"><option>Harini Mens PG</option></select>,
}));

const ROOM = {
  id: 3, roomNumber: '201', roomType: 'Double (2 beds)', buildingId: 1, buildingName: 'A block',
  floorId: 2, floorName: '2nd Floor', floorLevel: 2, totalBeds: 2, occupiedBeds: 1,
  monthlyRentPerBed: '12000', securityDeposit: '5000',
  beds: [{ id: 9, label: 'B', state: 'AVAILABLE', rent: '12000' }],
};
const REGISTERED = {
  id: 44, fullName: 'Harsha P', mobile: '9876543210', hostelName: 'Harini Mens PG', status: 'REGISTERED',
};

const setup = (props) => {
  const onDone = jest.fn();
  render(<ToastProvider><AdmitModal show onClose={() => {}} onDone={onDone} {...props} /></ToastProvider>);
  return { onDone, user: userEvent.setup() };
};

beforeEach(() => {
  jest.clearAllMocks();
  roomApi.list.mockResolvedValue({ content: [ROOM] });
  residentApi.list.mockResolvedValue({ content: [REGISTERED] });
  admissionApi.admit.mockResolvedValue({ id: 1 });
});

const admitButton = () => screen.getByRole('button', { name: /^Admit/ });

test('from a resident: pick a bed, and the room price comes with it', async () => {
  const { onDone, user } = setup({ resident: { id: 44, fullName: 'Harsha P', mobile: '9876543210', hostelId: 1 } });

  expect(admitButton()).toBeDisabled();
  await user.click(await screen.findByRole('radio', { name: /Bed B/ }));

  expect(screen.getByLabelText('Monthly rent (₹)')).toHaveValue('12000');
  expect(screen.getByLabelText('Security deposit (₹)')).toHaveValue('5000');

  await user.click(admitButton());

  await waitFor(() => expect(admissionApi.admit).toHaveBeenCalledWith(expect.objectContaining({
    residentId: 44, bedId: 9, monthlyRent: '12000', securityDeposit: '5000', billingCycle: 'MONTHLY',
  })));
  expect(onDone).toHaveBeenCalled();
});

test('from a free bed: the bed is fixed and a registered resident is chosen', async () => {
  const { user } = setup({ bed: { id: 9, label: 'B', roomNumber: '201', rent: '12000', deposit: '5000', hostelId: 1 } });

  expect(screen.getByText(/Room 201 · Bed B/)).toBeInTheDocument();
  expect(roomApi.list).not.toHaveBeenCalled(); // no bed picker when the bed is already known

  await user.click(await screen.findByRole('button', { name: /Harsha P/ }));
  await user.click(admitButton());

  await waitFor(() => expect(admissionApi.admit).toHaveBeenCalledWith(expect.objectContaining({
    residentId: 44, bedId: 9,
  })));
});

test('only residents waiting for a bed are offered', async () => {
  setup({ bed: { id: 9, label: 'B', roomNumber: '201', hostelId: 1 } });
  await waitFor(() => expect(residentApi.list).toHaveBeenCalledWith(expect.objectContaining({ status: 'REGISTERED' })));
});

test('a checkout date on or before the admission date is refused before sending', async () => {
  const { user } = setup({ bed: { id: 9, label: 'B', roomNumber: '201', rent: '12000', hostelId: 1 } });

  await user.click(await screen.findByRole('button', { name: /Harsha P/ }));
  await user.type(screen.getByLabelText('Expected checkout'), '2020-01-01');
  await user.click(admitButton());

  expect(await screen.findByRole('alert')).toHaveTextContent(/after the admission date/i);
  expect(admissionApi.admit).not.toHaveBeenCalled();
});

test('a rent that is not a number is refused before sending', async () => {
  const { user } = setup({ bed: { id: 9, label: 'B', roomNumber: '201', rent: '12000', hostelId: 1 } });

  await user.click(await screen.findByRole('button', { name: /Harsha P/ }));
  await user.clear(screen.getByLabelText('Monthly rent (₹)'));
  await user.type(screen.getByLabelText('Monthly rent (₹)'), '12k');
  await user.click(admitButton());

  expect(await screen.findByRole('alert')).toHaveTextContent(/valid monthly rent/i);
  expect(admissionApi.admit).not.toHaveBeenCalled();
});

test('a bed taken in the meantime is reported and the choice is cleared', async () => {
  admissionApi.admit.mockRejectedValue({
    response: { status: 409, data: { message: 'That bed is no longer available' } },
  });
  const { onDone, user } = setup({ resident: { id: 44, fullName: 'Harsha P', hostelId: 1 } });

  await user.click(await screen.findByRole('radio', { name: /Bed B/ }));
  await user.click(admitButton());

  expect(await screen.findByRole('alert')).toHaveTextContent('That bed is no longer available');
  expect(onDone).not.toHaveBeenCalled();
  expect(admitButton()).toBeDisabled(); // the bed is deselected, so there is nothing to retry into
});

test('a custom billing cycle sends its months, and a standard one does not', async () => {
  const { user } = setup({ bed: { id: 9, label: 'B', roomNumber: '201', rent: '12000', hostelId: 1 } });

  await user.click(await screen.findByRole('button', { name: /Harsha P/ }));
  await user.selectOptions(screen.getByLabelText('Billing cycle'), 'CUSTOM');
  await user.clear(screen.getByLabelText('Months per bill'));
  await user.type(screen.getByLabelText('Months per bill'), '3');
  await user.click(admitButton());

  await waitFor(() => expect(admissionApi.admit).toHaveBeenCalledWith(expect.objectContaining({
    billingCycle: 'CUSTOM', cycleMonths: 3,
  })));
});

test('the admission date cannot be set in the future', async () => {
  setup({ bed: { id: 9, label: 'B', roomNumber: '201', hostelId: 1 } });
  const field = screen.getByLabelText('Admission date');
  expect(field).toHaveAttribute('max', field.value);
});

test('a WhatsApp confirmation is sent when the resident consented', async () => {
  const { user } = setup({ resident: { id: 44, fullName: 'Harsha P', hostelId: 1, whatsappOptIn: true } });

  await user.click(await screen.findByRole('radio', { name: /Bed B/ }));
  await user.click(admitButton());

  await waitFor(() => expect(admissionApi.admit).toHaveBeenCalledWith(expect.objectContaining({ sendWhatsApp: true })));
});

test('no WhatsApp confirmation without consent', async () => {
  const { user } = setup({ resident: { id: 45, fullName: 'No Consent', hostelId: 1 } });

  await user.click(await screen.findByRole('radio', { name: /Bed B/ }));
  await user.click(admitButton());

  await waitFor(() => expect(admissionApi.admit).toHaveBeenCalledWith(expect.objectContaining({ sendWhatsApp: false })));
});

test('nothing is sent until both ends are chosen', async () => {
  setup({});
  await waitFor(() => expect(residentApi.list).toHaveBeenCalled());
  expect(within(screen.getByRole('dialog')).getByRole('button', { name: /^Admit/ })).toBeDisabled();
});

test('an advance received is recorded with the admission', async () => {
  const { user } = setup({ bed: { id: 9, label: 'B', roomNumber: '201', rent: '12000', hostelId: 1 } });

  await user.click(await screen.findByRole('button', { name: /Harsha P/ }));
  await user.type(screen.getByLabelText('Advance received (₹, optional)'), '2000');
  await user.selectOptions(screen.getByLabelText('Paid by'), 'UPI');
  await user.click(admitButton());

  await waitFor(() => expect(admissionApi.admit).toHaveBeenCalledWith(expect.objectContaining({
    advancePayment: { amount: '2000', method: 'UPI', transactionReference: null },
  })));
});

test('a reserved bed admits its guest against the booking', async () => {
  roomApi.list.mockResolvedValue({
    content: [{ ...ROOM, beds: [{ id: 11, label: 'C', state: 'RESERVED', rent: '12000', reservation: { bookingId: 5, guestName: 'Arun' } }] }],
  });
  const { user } = setup({ resident: { id: 44, fullName: 'Arun', hostelId: 1 } });

  await user.click(await screen.findByRole('radio', { name: /Bed C/ }));
  await user.click(admitButton());

  await waitFor(() => expect(admissionApi.admit).toHaveBeenCalledWith(expect.objectContaining({ bedId: 11, bookingId: 5 })));
});
