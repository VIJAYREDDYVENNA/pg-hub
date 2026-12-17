import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter } from 'react-router-dom';
import ResidentFormPage from './ResidentFormPage';
import { admissionApi, residentApi } from '../../services/endpoints';

jest.mock('../../services/endpoints', () => ({
  admissionApi: { admit: jest.fn() },
  residentApi: { create: jest.fn(), get: jest.fn(), update: jest.fn(), uploadDocument: jest.fn() },
}));
jest.mock('../../services/apiClient', () => ({ errorMessage: (e) => e.message }));
jest.mock('../../context/AuthContext', () => ({ useAuth: () => ({ can: () => true }) }));
jest.mock('../../context/ToastContext', () => ({ useToast: () => ({ notify: jest.fn() }) }));
jest.mock('../../context/HostelContext', () => {
  const hostels = [{ id: 1, name: 'Sunrise' }];
  return { useHostels: () => ({ hostels, selectedHostelId: 1 }) };
});
jest.mock('../../components/residents/VacancyPicker', () => ({
  __esModule: true,
  default: ({ onChoose }) => (
    <button type="button" onClick={() => onChoose({ id: 40, label: 'A', rent: 6500, room: { title: 'Room 101', deposit: 10000 } })}>
      Pick bed A
    </button>
  ),
}));

beforeEach(() => jest.clearAllMocks());

test('a new resident gets the ID scan uploaded and then the chosen bed', async () => {
  residentApi.create.mockResolvedValue({ id: 7, fullName: 'Ravi' });
  residentApi.uploadDocument.mockResolvedValue({});
  admissionApi.admit.mockResolvedValue({});
  const user = userEvent.setup();
  render(<MemoryRouter><ResidentFormPage /></MemoryRouter>);

  await user.type(screen.getByLabelText(/^Full name/), 'Ravi');
  await user.type(screen.getByLabelText(/^Mobile/), '9876543210');
  await user.type(screen.getByLabelText('Emergency contact name'), 'Sita');
  await user.click(screen.getByLabelText('Guardian is the same person as the emergency contact'));
  const scan = new File(['x'], 'aadhaar.pdf', { type: 'application/pdf' });
  await user.upload(screen.getByLabelText('Upload a scan (PDF or image)'), scan);
  await user.click(screen.getByRole('button', { name: 'Pick bed A' }));
  await user.click(screen.getByRole('button', { name: 'Add resident' }));

  await waitFor(() => expect(admissionApi.admit).toHaveBeenCalledWith(expect.objectContaining({
    residentId: 7, bedId: 40, monthlyRent: '6500', securityDeposit: '10000',
  })));
  expect(residentApi.create).toHaveBeenCalledWith(expect.objectContaining({ guardianName: 'Sita' }));
  expect(residentApi.uploadDocument).toHaveBeenCalledWith(7, scan, 'ID_PROOF');
});
