import { render, screen } from '@testing-library/react';
import DocumentViewer from './DocumentViewer';
import api from '../../services/apiClient';

jest.mock('../../services/apiClient', () => ({
  __esModule: true,
  default: { get: jest.fn() },
  errorMessage: (e, fallback) => e?.message || fallback,
}));

const blobUrl = 'blob:mock/1';

beforeEach(() => {
  jest.clearAllMocks();
  URL.createObjectURL = jest.fn(() => blobUrl);
  URL.revokeObjectURL = jest.fn();
  api.get.mockResolvedValue({ data: new Blob(['x']) });
});

const doc = (over = {}) => ({
  id: 7, originalName: 'aadhaar.pdf', contentType: 'application/pdf', url: '/api/files/7', ...over,
});

test('fetches the file through the authenticated client, not a bare src', async () => {
  render(<DocumentViewer doc={doc()} onClose={() => {}} />);
  expect(await screen.findByTitle('aadhaar.pdf')).toBeInTheDocument();
  // The /api prefix belongs to the proxy, not to the client's own base path.
  expect(api.get).toHaveBeenCalledWith('/files/7', { responseType: 'blob' });
});

test('a PDF is shown in a frame and offered for download under its own name', async () => {
  render(<DocumentViewer doc={doc()} onClose={() => {}} />);

  expect(await screen.findByTitle('aadhaar.pdf')).toHaveAttribute('src', blobUrl);
  const link = screen.getByRole('link', { name: /download/i });
  expect(link).toHaveAttribute('download', 'aadhaar.pdf');
  expect(link).toHaveAttribute('href', blobUrl);
});

test('an image is shown inline', async () => {
  render(<DocumentViewer doc={doc({ originalName: 'pan.png', contentType: 'image/png' })} onClose={() => {}} />);
  expect(await screen.findByAltText('pan.png')).toHaveAttribute('src', blobUrl);
});

test('a file that cannot be previewed is still downloadable', async () => {
  render(<DocumentViewer doc={doc({ originalName: 'scan.docx', contentType: 'application/msword' })} onClose={() => {}} />);

  expect(await screen.findByText(/cannot be shown here/i)).toBeInTheDocument();
  expect(screen.getByRole('link', { name: /download/i })).toHaveAttribute('download', 'scan.docx');
});

test('a file that fails to load says so instead of showing an empty frame', async () => {
  api.get.mockRejectedValue(new Error('Not found'));
  render(<DocumentViewer doc={doc()} onClose={() => {}} />);

  expect(await screen.findByRole('alert')).toHaveTextContent('Not found');
  expect(screen.queryByTitle('aadhaar.pdf')).not.toBeInTheDocument();
  expect(screen.queryByRole('link', { name: /download/i })).not.toBeInTheDocument();
});

test('the blob is released when the viewer closes', async () => {
  const { unmount } = render(<DocumentViewer doc={doc()} onClose={() => {}} />);
  await screen.findByTitle('aadhaar.pdf');

  unmount();
  expect(URL.revokeObjectURL).toHaveBeenCalledWith(blobUrl);
});
