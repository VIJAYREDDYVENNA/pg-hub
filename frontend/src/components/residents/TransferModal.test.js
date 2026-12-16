import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { TransferModal } from './AdmissionDialogs';
import { ToastProvider } from '../../context/ToastContext';
import { admissionApi, roomApi } from '../../services/endpoints';

jest.mock('../../services/endpoints', () => ({
  admissionApi: { get: jest.fn(), transfer: jest.fn() },
  roomApi: { list: jest.fn() },
}));
jest.mock('../common/HostelFilter', () => ({
  __esModule: true,
  default: ({ id }) => <select id={id} aria-label="Hostel"><option>Harini Mens PG</option></select>,
}));

const ROOM = {
  id: 3, roomNumber: '305', roomType: 'Single', buildingId: 1, buildingName: 'A block',
  floorId: 2, floorName: '3rd Floor', floorLevel: 3, totalBeds: 1, occupiedBeds: 0,
  monthlyRentPerBed: '15000', securityDeposit: '5000',
  beds: [{ id: 21, label: 'A', state: 'AVAILABLE', rent: '15000' }],
};
const ADMISSION = {
  id: 77, residentId: 44, hostelId: 1, monthlyRent: '12000', status: 'ACTIVE',
  currentBed: {
    bedId: 9, bedLabel: 'B', roomNumber: '201', hostelName: 'Harini Mens PG',
    buildingName: 'A block', floorName: '2nd Floor', startDate: '2026-11-01',
  },
};

const setup = (props) => {
  const onDone = jest.fn();
  render(<ToastProvider><TransferModal onClose={() => {}} onDone={onDone} {...props} /></ToastProvider>);
  return { onDone, user: userEvent.setup() };
};

beforeEach(() => {
  jest.clearAllMocks();
  roomApi.list.mockResolvedValue({ content: [ROOM] });
  admissionApi.get.mockResolvedValue(ADMISSION);
  admissionApi.transfer.mockResolvedValue({});
});

test('given the whole stay, it does not re-read it', async () => {
  setup({ admission: ADMISSION });

  expect(await screen.findByText(/Room 201 · Bed B/)).toBeInTheDocument();
  expect(admissionApi.get).not.toHaveBeenCalled();
});

test('given only an id, it reads the stay and shows where the resident is now', async () => {
  setup({ admissionId: 77 });

  expect(await screen.findByText(/Room 201 · Bed B/)).toBeInTheDocument();
  expect(admissionApi.get).toHaveBeenCalledWith(77);
});

test('the move is sent for the right stay and bed', async () => {
  const { onDone, user } = setup({ admissionId: 77 });

  await user.click(await screen.findByRole('radio', { name: /Bed A/ }));
  await user.click(screen.getByRole('button', { name: /^Transfer/ }));

  await waitFor(() => expect(admissionApi.transfer).toHaveBeenCalledWith(77, expect.objectContaining({ newBedId: 21 })));
  expect(onDone).toHaveBeenCalled();
});

test('the transfer date cannot predate the current bed or be in the future', async () => {
  setup({ admission: ADMISSION });

  const field = await screen.findByLabelText('Transfer date');
  expect(field).toHaveAttribute('min', '2026-11-01');
  expect(field).toHaveAttribute('max', field.value);
});

test('the bed they are in now is not offered as a destination', async () => {
  roomApi.list.mockResolvedValue({
    content: [{ ...ROOM, roomNumber: '201', beds: [{ id: 9, label: 'B', state: 'AVAILABLE', rent: '12000' }] }],
  });
  setup({ admission: ADMISSION });

  expect(await screen.findByText(/No other free bed/)).toBeInTheDocument();
});

test('a stay that cannot be loaded says so instead of showing an empty form', async () => {
  admissionApi.get.mockRejectedValue(new Error('Not found'));
  setup({ admissionId: 77 });

  expect(await screen.findByRole('alert')).toBeInTheDocument();
  expect(screen.queryByLabelText('Transfer date')).not.toBeInTheDocument();
});

describe('rent when the sharing type changes', () => {
  const pickTheSingle = async (user) => user.click(await screen.findByRole('radio', { name: /Bed A/ }));

  test('the new room’s rent is filled in and sent', async () => {
    const { user } = setup({ admission: ADMISSION });

    await pickTheSingle(user);
    expect(screen.getByLabelText('New monthly rent (₹)')).toHaveValue('15000');

    await user.click(screen.getByRole('button', { name: /^Transfer/ }));
    await waitFor(() => expect(admissionApi.transfer).toHaveBeenCalledWith(77, expect.objectContaining({
      newMonthlyRent: '15000',
    })));
  });

  test('the difference is spelled out, including which way it goes', async () => {
    const { user } = setup({ admission: ADMISSION });

    await pickTheSingle(user);
    expect(screen.getByText(/Single at ₹15,000/)).toBeInTheDocument();
    expect(screen.getByText(/₹3,000 more than now/)).toBeInTheDocument();
    expect(screen.getByText(/already raised do not change/)).toBeInTheDocument();
  });

  test('a cheaper room reads as less, not as a negative amount', async () => {
    roomApi.list.mockResolvedValue({
      content: [{ ...ROOM, roomType: 'Triple', monthlyRentPerBed: '9000', beds: [{ id: 21, label: 'A', state: 'AVAILABLE', rent: '9000' }] }],
    });
    const { user } = setup({ admission: ADMISSION });

    await pickTheSingle(user);
    expect(screen.getByText(/₹3,000 less than now/)).toBeInTheDocument();
  });

  test('the old rent can be kept with one click', async () => {
    const { user } = setup({ admission: ADMISSION });

    await pickTheSingle(user);
    await user.click(screen.getByRole('button', { name: /Keep ₹12,000/ }));

    expect(screen.getByLabelText('New monthly rent (₹)')).toHaveValue('12000');
    await user.click(screen.getByRole('button', { name: /^Transfer/ }));
    await waitFor(() => expect(admissionApi.transfer).toHaveBeenCalledWith(77, expect.objectContaining({
      newMonthlyRent: '12000',
    })));
  });

  test('a same-priced room says so and offers nothing to undo', async () => {
    roomApi.list.mockResolvedValue({
      content: [{ ...ROOM, beds: [{ id: 21, label: 'A', state: 'AVAILABLE', rent: '12000' }] }],
    });
    const { user } = setup({ admission: ADMISSION });

    await pickTheSingle(user);
    expect(screen.getByText('Same rent as now.')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /Keep ₹/ })).not.toBeInTheDocument();
  });

  test('a different deposit is flagged, since a transfer does not move it', async () => {
    roomApi.list.mockResolvedValue({
      content: [{ ...ROOM, securityDeposit: '8000' }],
    });
    const { user } = setup({ admission: { ...ADMISSION, securityDeposit: '5000' } });

    await pickTheSingle(user);
    expect(screen.getByRole('status')).toHaveTextContent(/deposit is ₹8,000; ₹5,000 is held/);
    expect(screen.getByRole('status')).toHaveTextContent(/collect or refund the difference/i);
  });

  test('an unchanged deposit is not mentioned at all', async () => {
    const { user } = setup({ admission: { ...ADMISSION, securityDeposit: '5000' } });

    await pickTheSingle(user);
    expect(screen.queryByRole('status')).not.toBeInTheDocument();
  });
});

test('nothing is sent until a bed is chosen', async () => {
  setup({ admission: ADMISSION });
  expect(await screen.findByRole('button', { name: /^Transfer/ })).toBeDisabled();
});
