import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import AdmitModal from './AdmitModal';
import { admissionApi, roomApi } from '../../services/endpoints';

jest.mock('../../services/endpoints', () => ({ admissionApi: { admit: jest.fn() }, roomApi: { list: jest.fn() } }));
jest.mock('../../services/apiClient', () => ({ errorMessage: (e) => e.message }));
jest.mock('../../context/AuthContext', () => ({ useAuth: () => ({ can: () => true }) }));
jest.mock('../../context/ToastContext', () => ({ useToast: () => ({ notify: jest.fn() }) }));
jest.mock('../../context/HostelContext', () => ({ useHostels: () => ({ hostels: [{ id: 1, name: 'Sunrise' }] }) }));

const room = {
  id: 30, buildingId: 10, buildingName: 'Block A', floorId: 20, floorName: 'Ground', roomNumber: '101',
  monthlyRentPerBed: 6000, securityDeposit: 10000, beds: [{ id: 40, label: 'A', state: 'AVAILABLE', rent: 6500 }],
};

test('admits into the chosen bed with rent and deposit filled from it', async () => {
  roomApi.list.mockResolvedValue({ content: [room], totalPages: 1 });
  admissionApi.admit.mockResolvedValue({});
  const onDone = jest.fn();
  const user = userEvent.setup();
  render(<AdmitModal resident={{ id: 7, hostelId: 1, fullName: 'Ravi', whatsappOptIn: true }} onClose={() => {}} onDone={onDone} />);

  await screen.findByRole('option', { name: 'Block A' });
  await user.selectOptions(screen.getByLabelText(/^Building/), '10');
  await user.selectOptions(screen.getByLabelText(/^Floor/), '20');
  await user.selectOptions(screen.getByLabelText(/^Room/), '30');
  await user.selectOptions(screen.getByLabelText(/^Available bed/), '40');
  await waitFor(() => expect(screen.getByLabelText(/^Monthly rent/).value).toBe('6500'));
  await user.click(screen.getByRole('button', { name: 'Admit' }));

  await waitFor(() => expect(onDone).toHaveBeenCalled());
  expect(admissionApi.admit).toHaveBeenCalledWith(expect.objectContaining({
    residentId: 7, bedId: 40, monthlyRent: '6500', securityDeposit: '10000', billingCycle: 'MONTHLY',
    advancePayment: null, sendWhatsApp: true,
  }));
});
