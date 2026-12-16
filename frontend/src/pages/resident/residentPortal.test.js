import { screen, within } from '@testing-library/react';
import { Route, Routes } from 'react-router-dom';
import ResidentLayout from '../../layouts/ResidentLayout';
import ResidentHomePage from './ResidentHomePage';
import ResidentPaymentsPage from './ResidentPaymentsPage';
import ResidentComplaintsPage from './ResidentComplaintsPage';
import ResidentNoticesPage from './ResidentNoticesPage';
import ResidentDocumentsPage from './ResidentDocumentsPage';
import { setAuth } from '../../test/authMock';
import { renderApp } from '../../test/renderUtils';
import { residentPortalApi } from '../../services/endpoints';

jest.mock('../../context/AuthContext', () => require('../../test/authMock').factory());
jest.mock('../../services/endpoints', () => ({
  residentPortalApi: {
    dashboard: jest.fn(),
    invoices: jest.fn(),
    payments: jest.fn(),
    paymentConfig: jest.fn(),
    complaints: jest.fn(),
    announcements: jest.fn(),
    forInvoice: jest.fn(),
    receiptUrl: jest.fn(),
    documents: jest.fn(),
    documentSummary: jest.fn(),
    uploadDocument: jest.fn(),
    documentFileUrl: (id) => `/resident/documents/${id}/file`,
  },
}));

const STAY = {
  residentId: 5, fullName: 'Asha Rao', mobile: '9876543210', hostelName: 'Urban Nest Co-Living',
  buildingName: 'Block A', floorName: 'Ground floor', roomNumber: '101', bedLabel: 'B',
  admissionDate: '2026-01-15', expectedCheckoutDate: null, monthlyRent: 7500, status: 'ACTIVE', readOnly: false,
};

const dashboard = (over = {}) => ({
  stay: STAY, outstandingBalance: 7500, nextDueDate: '2026-12-05', openInvoiceCount: 1,
  openComplaints: 2, announcements: [{ id: 1, title: 'Water supply', body: 'Off 10-11am.', createdAt: '2026-11-01T04:00:00Z' }],
  vacateRequest: null, pendingDocumentCount: 0, ...over,
});

beforeEach(() => {
  jest.clearAllMocks();
  // jsdom has no scrollTo, and the layout calls it on every navigation.
  window.scrollTo = jest.fn();
  // The layout asks for this on every navigation to drive the Documents badge.
  residentPortalApi.documentSummary.mockResolvedValue({ pending: 0 });
  setAuth({ user: { id: 5, fullName: 'Asha Rao', roles: ['RESIDENT'] }, resident: true });
});

describe('resident home', () => {
  test('shows the balance, the room and a way to pay', async () => {
    residentPortalApi.dashboard.mockResolvedValue(dashboard());
    renderApp(<ResidentHomePage />);

    const hero = await screen.findByLabelText('Account summary');
    expect(within(hero).getByText('Outstanding balance')).toBeInTheDocument();
    expect(within(hero).getByText(/7,500/)).toBeInTheDocument();
    expect(within(hero).getByText(/Room 101 · Bed B/)).toBeInTheDocument();
    expect(within(hero).getByRole('link', { name: /pay now/i })).toBeInTheDocument();
  });

  test('a settled account shows no amount owing and no pay button', async () => {
    residentPortalApi.dashboard.mockResolvedValue(dashboard({ outstandingBalance: 0, openInvoiceCount: 0 }));
    renderApp(<ResidentHomePage />);

    const hero = await screen.findByLabelText('Account summary');
    expect(within(hero).getByText('Nothing due right now')).toBeInTheDocument();
    expect(within(hero).queryByRole('link', { name: /pay now/i })).not.toBeInTheDocument();
  });

  test('outstanding document requests are announced with a way through to them', async () => {
    residentPortalApi.dashboard.mockResolvedValue(dashboard({ pendingDocumentCount: 2 }));
    renderApp(<ResidentHomePage />);

    expect(await screen.findByText(/has asked you for/i)).toBeInTheDocument();
    expect(screen.getByText('2 documents')).toBeInTheDocument();
    expect(screen.getByRole('link', { name: /send them/i })).toBeInTheDocument();
  });

  test('nothing is said about documents when none are owed', async () => {
    residentPortalApi.dashboard.mockResolvedValue(dashboard());
    renderApp(<ResidentHomePage />);

    await screen.findByLabelText('Account summary');
    expect(screen.queryByText(/has asked you for/i)).not.toBeInTheDocument();
  });

  test('a resident whose stay has ended is not offered the pay button', async () => {
    setAuth({ user: { id: 5, fullName: 'Asha Rao', roles: ['RESIDENT'], readOnly: true }, resident: true });
    residentPortalApi.dashboard.mockResolvedValue(dashboard());
    renderApp(<ResidentHomePage />);

    const hero = await screen.findByLabelText('Account summary');
    expect(within(hero).queryByRole('link', { name: /pay now/i })).not.toBeInTheDocument();
  });
});

describe('resident bills', () => {
  test('totals the outstanding balance and what has been paid', async () => {
    residentPortalApi.invoices.mockResolvedValue([
      { id: 1, invoiceNumber: 'INV-1', dueDate: '2026-11-05', balance: 2500, status: 'PENDING' },
      { id: 2, invoiceNumber: 'INV-2', dueDate: '2026-10-05', balance: 0, status: 'PAID' },
    ]);
    residentPortalApi.payments.mockResolvedValue([
      { id: 9, receiptNumber: 'R-9', amount: 5000, paymentDate: '2026-10-06', method: 'UPI' },
    ]);
    residentPortalApi.paymentConfig.mockResolvedValue(null);
    renderApp(<ResidentPaymentsPage />);

    expect(await screen.findByLabelText('Outstanding')).toHaveTextContent(/2,500/);
    expect(screen.getByLabelText('Unpaid bills')).toHaveTextContent('1');
    expect(screen.getByLabelText('Paid to date')).toHaveTextContent(/5,000/);
  });
});

describe('resident issues', () => {
  test('counts only the issues still being worked on', async () => {
    residentPortalApi.complaints.mockResolvedValue([
      { id: 1, title: 'Fan broken', status: 'OPEN', createdAt: '2026-11-01T04:00:00Z' },
      { id: 2, title: 'Tap leaking', status: 'IN_PROGRESS', createdAt: '2026-11-02T04:00:00Z' },
      { id: 3, title: 'Light fixed', status: 'RESOLVED', createdAt: '2026-10-02T04:00:00Z' },
    ]);
    renderApp(<ResidentComplaintsPage />);

    expect(await screen.findByText('2 still being looked at.')).toBeInTheDocument();
  });
});

describe('resident notices', () => {
  test('lists the notices that were posted', async () => {
    residentPortalApi.announcements.mockResolvedValue([
      { id: 1, title: 'Water supply', body: 'Off 10-11am.', createdAt: '2026-11-01T04:00:00Z' },
    ]);
    renderApp(<ResidentNoticesPage />);

    expect(await screen.findByText('Water supply')).toBeInTheDocument();
    expect(screen.getByText('Off 10-11am.')).toBeInTheDocument();
  });
});

describe('resident documents', () => {
  const asked = {
    id: 11, label: 'Aadhaar card (front and back)', note: 'Both sides in one file',
    status: 'REQUESTED', docType: 'ID_PROOF', requirementId: 4, createdAt: '2026-11-01T04:00:00Z',
  };
  const sent = {
    id: 12, label: 'Rental agreement', status: 'SUBMITTED', docType: 'AGREEMENT', requirementId: 5,
    fileId: 99, fileName: 'agreement.pdf', contentType: 'application/pdf', sizeBytes: 204800,
    submittedAt: '2026-11-10T04:00:00Z',
  };

  test('separates what is still wanted from what has already been sent', async () => {
    residentPortalApi.documents.mockResolvedValue([asked, sent]);
    renderApp(<ResidentDocumentsPage />);

    expect(await screen.findByText('Asked for')).toBeInTheDocument();
    expect(screen.getByText('Aadhaar card (front and back)')).toBeInTheDocument();
    expect(screen.getByText('Both sides in one file')).toBeInTheDocument();

    expect(screen.getByText('Already sent')).toBeInTheDocument();
    expect(screen.getByText('Rental agreement')).toBeInTheDocument();
    expect(screen.getByText(/agreement\.pdf/)).toBeInTheDocument();

    expect(screen.getByLabelText('File for Aadhaar card (front and back)')).toBeInTheDocument();
  });

  test('says so plainly when the hostel wants nothing', async () => {
    residentPortalApi.documents.mockResolvedValue([]);
    renderApp(<ResidentDocumentsPage />);

    expect(await screen.findByText('Nothing to send')).toBeInTheDocument();
  });

  test('a resident whose stay has ended cannot upload, but can still open what they sent', async () => {
    setAuth({ user: { id: 5, fullName: 'Asha Rao', roles: ['RESIDENT'], readOnly: true }, resident: true });
    residentPortalApi.documents.mockResolvedValue([asked, sent]);
    renderApp(<ResidentDocumentsPage />);

    expect(await screen.findByText(/your stay has ended/i)).toBeInTheDocument();
    expect(screen.queryByLabelText('File for Aadhaar card (front and back)')).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Replace' })).not.toBeInTheDocument();
    expect(screen.getByRole('button', { name: /open/i })).toBeInTheDocument();
  });
});

describe('resident shell', () => {
  test('every section is reachable from the navigation, and sign out is always present', async () => {
    renderApp(
      <Routes>
        <Route path="/resident" element={<ResidentLayout />}>
          <Route index element={<div>Home body</div>} />
        </Route>
      </Routes>,
      { route: '/resident' }
    );

    // Awaited because the layout fetches the outstanding-document count on mount.
    const nav = await screen.findByRole('navigation', { name: 'Resident sections' });
    ['Home', 'Rent & bills', 'Issues', 'Documents', 'Notices', 'My stay'].forEach((label) => {
      expect(within(nav).getByRole('link', { name: label })).toBeInTheDocument();
    });
    expect(screen.getByRole('button', { name: /sign out/i })).toBeInTheDocument();
  });

  test('the Documents section carries a count while papers are outstanding', async () => {
    residentPortalApi.documentSummary.mockResolvedValue({ pending: 2 });
    renderApp(
      <Routes>
        <Route path="/resident" element={<ResidentLayout />}>
          <Route index element={<div>Home body</div>} />
        </Route>
      </Routes>,
      { route: '/resident' }
    );

    expect(await screen.findByLabelText('2 documents to send')).toHaveTextContent('2');
  });

  test('no count is shown once everything has been sent', async () => {
    residentPortalApi.documentSummary.mockResolvedValue({ pending: 0 });
    renderApp(
      <Routes>
        <Route path="/resident" element={<ResidentLayout />}>
          <Route index element={<div>Home body</div>} />
        </Route>
      </Routes>,
      { route: '/resident' }
    );

    const nav = await screen.findByRole('navigation', { name: 'Resident sections' });
    expect(within(nav).getByRole('link', { name: 'Documents' })).toBeInTheDocument();
    expect(screen.queryByLabelText(/documents? to send/)).not.toBeInTheDocument();
  });
});
