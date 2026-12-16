import { render, screen, within } from '@testing-library/react';
import BedPicker from './BedPicker';
import { roomApi } from '../../services/endpoints';

jest.mock('../../services/endpoints', () => ({ roomApi: { list: jest.fn() } }));

const room = (beds) => ({
  id: 3, roomNumber: '201', roomType: 'Triple', buildingId: 1, buildingName: 'A block',
  floorId: 2, floorName: '2nd Floor', floorLevel: 2, totalBeds: 3, occupiedBeds: 2,
  monthlyRentPerBed: '12000', securityDeposit: '5000', beds,
});

const BEDS = [
  { id: 9, label: 'A', state: 'OCCUPIED', rent: '12000', resident: { residentId: 1, name: 'Ravi Kumar' } },
  { id: 10, label: 'B', state: 'AVAILABLE', rent: '12000' },
  { id: 11, label: 'C', state: 'RESERVED', rent: '12000', reservation: { bookingId: 5, guestName: 'Arun' } },
];

beforeEach(() => jest.clearAllMocks());

const beds = () => within(screen.getByRole('radiogroup', { name: /Beds in room 201/ }));

test('a taken bed is shown with who holds it, and cannot be chosen', async () => {
  roomApi.list.mockResolvedValue({ content: [room(BEDS)] });
  render(<BedPicker hostelId={1} onSelect={() => {}} />);

  expect(await screen.findByText('Ravi Kumar')).toBeInTheDocument();
  expect(beds().getByRole('button', { name: /Bed A/ })).toBeDisabled();
  expect(beds().getByText(/Reserved · Arun/)).toBeInTheDocument();
  expect(beds().getByRole('button', { name: /Bed C/ })).toBeDisabled();
});

test('the free bed is still the only one that can be picked', async () => {
  roomApi.list.mockResolvedValue({ content: [room(BEDS)] });
  render(<BedPicker hostelId={1} onSelect={() => {}} />);

  const free = await screen.findByRole('radio', { name: /Bed B/ });
  expect(free).toBeEnabled();
  expect(beds().getAllByRole('radio')).toHaveLength(1);
});

test('a bed under maintenance says so rather than naming nobody', async () => {
  roomApi.list.mockResolvedValue({
    content: [room([{ id: 12, label: 'A', state: 'UNDER_MAINTENANCE', maintenance: true, rent: '12000' },
      { id: 13, label: 'B', state: 'AVAILABLE', rent: '12000' }])],
  });
  render(<BedPicker hostelId={1} onSelect={() => {}} />);

  expect(await screen.findByText('Under maintenance')).toBeInTheDocument();
});

test("a resident's own bed is marked as where they are now, not as someone else's", async () => {
  roomApi.list.mockResolvedValue({ content: [room(BEDS)] });
  render(<BedPicker hostelId={1} onSelect={() => {}} excludeBedId={9} />);

  expect(await screen.findByText('Here now')).toBeInTheDocument();
  expect(screen.queryByText('Ravi Kumar')).not.toBeInTheDocument();
});

test('a name withheld by privacy rules still shows the bed as taken', async () => {
  roomApi.list.mockResolvedValue({
    content: [room([{ id: 9, label: 'A', state: 'OCCUPIED', rent: '12000', resident: { residentId: 1, name: null } },
      { id: 10, label: 'B', state: 'AVAILABLE', rent: '12000' }])],
  });
  render(<BedPicker hostelId={1} onSelect={() => {}} />);

  expect(await screen.findByText('Occupied')).toBeInTheDocument();
});
