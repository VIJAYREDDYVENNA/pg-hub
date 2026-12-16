import { useState } from 'react';
import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import IdDocumentFiles from './IdDocumentFiles';
import { ToastProvider } from '../../context/ToastContext';
import { residentApi } from '../../services/endpoints';

jest.mock('../../services/endpoints', () => ({
  residentApi: { uploadDocument: jest.fn() },
}));
jest.mock('../common/DocumentViewer', () => ({
  __esModule: true,
  default: ({ doc, onClose }) => (
    <div role="dialog" aria-label={`Viewing ${doc.originalName}`}>
      <button type="button" onClick={onClose}>Close viewer</button>
    </div>
  ),
}));

const ID_DOC = {
  id: 7, originalName: 'aadhaar.pdf', contentType: 'application/pdf', category: 'ID_PROOF',
  sizeBytes: 240000, createdAt: '2026-12-01T10:00:00Z', url: '/api/files/7',
};
const OTHER_DOC = { ...ID_DOC, id: 8, originalName: 'agreement.pdf', category: 'AGREEMENT' };

/** The panel as the form holds it: the pending file lives in the parent. */
function Host({ residentId, documents, onUploaded }) {
  const [pending, setPending] = useState(null);
  return (
    <ToastProvider>
      <IdDocumentFiles residentId={residentId} documents={documents} onUploaded={onUploaded}
        pendingFile={pending} setPendingFile={setPending} />
    </ToastProvider>
  );
}

const setup = (props = {}) => {
  const onUploaded = jest.fn();
  render(<Host onUploaded={onUploaded} {...props} />);
  return { onUploaded, user: userEvent.setup() };
};

const file = (name = 'scan.pdf') => new File(['x'], name, { type: 'application/pdf' });
const input = () => screen.getByLabelText(/upload a scan|upload another scan/i);

beforeEach(() => jest.clearAllMocks());

test('on an existing resident the scan uploads as soon as it is chosen', async () => {
  residentApi.uploadDocument.mockResolvedValue({});
  const { onUploaded, user } = setup({ residentId: 12, documents: [] });

  await user.upload(input(), file());

  await waitFor(() => expect(residentApi.uploadDocument).toHaveBeenCalledWith(12, expect.any(File), 'ID_PROOF'));
  await waitFor(() => expect(onUploaded).toHaveBeenCalled());
});

test('before the resident exists the scan is held, not uploaded', async () => {
  const { user } = setup({ residentId: null, documents: [] });

  await user.upload(input(), file('pan.pdf'));

  expect(residentApi.uploadDocument).not.toHaveBeenCalled();
  expect(await screen.findByText(/pan\.pdf will be uploaded when you save/i)).toBeInTheDocument();
});

test('a failed upload is reported and does not pretend to have worked', async () => {
  residentApi.uploadDocument.mockRejectedValue({ response: { data: { message: 'File too large' } } });
  const { onUploaded, user } = setup({ residentId: 12, documents: [] });

  await user.upload(input(), file());

  expect(await screen.findByText('File too large')).toBeInTheDocument();
  expect(onUploaded).not.toHaveBeenCalled();
});

test('only ID proofs are listed here; the rest stay on the profile', () => {
  setup({ residentId: 12, documents: [ID_DOC, OTHER_DOC] });

  expect(screen.getByText('aadhaar.pdf')).toBeInTheDocument();
  expect(screen.queryByText('agreement.pdf')).not.toBeInTheDocument();
});

test('an uploaded scan opens in the viewer without leaving the form', async () => {
  const { user } = setup({ residentId: 12, documents: [ID_DOC] });

  await user.click(screen.getByRole('button', { name: /view/i }));
  expect(screen.getByRole('dialog', { name: 'Viewing aadhaar.pdf' })).toBeInTheDocument();

  await user.click(screen.getByRole('button', { name: 'Close viewer' }));
  expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
});

test('the upload box is hidden from staff who cannot manage residents', () => {
  render(
    <ToastProvider>
      <IdDocumentFiles residentId={12} documents={[ID_DOC]} canManage={false} />
    </ToastProvider>,
  );
  expect(screen.queryByLabelText(/upload/i)).not.toBeInTheDocument();
  expect(screen.getByRole('button', { name: /view/i })).toBeInTheDocument();
});
