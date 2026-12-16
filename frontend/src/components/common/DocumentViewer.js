import { useEffect, useState } from 'react';
import Modal from './Modal';
import Icon from './Icon';
import api, { errorMessage } from '../../services/apiClient';

/**
 * Shows an uploaded file without leaving the page.
 *
 * Uploads sit behind the Authorization header, so the file cannot simply be pointed at with a `src`:
 * it is fetched once as a blob, and that single copy serves both the preview and the download. Images
 * and PDFs are shown inline; anything else is offered as a download rather than rendered as mojibake.
 */
export default function DocumentViewer({ doc, onClose }) {
  const [url, setUrl] = useState(null);
  const [error, setError] = useState(null);
  const src = doc?.url;

  useEffect(() => {
    let objectUrl;
    let alive = true;
    setUrl(null); setError(null);
    if (src) {
      api.get(String(src).replace(/^\/api/, ''), { responseType: 'blob' })
        .then((r) => { if (alive) { objectUrl = URL.createObjectURL(r.data); setUrl(objectUrl); } })
        .catch((e) => { if (alive) setError(errorMessage(e, 'Could not open this file.')); });
    }
    return () => { alive = false; if (objectUrl) URL.revokeObjectURL(objectUrl); };
  }, [src]);

  if (!doc) return null;
  const type = doc.contentType || '';
  const isImage = type.startsWith('image/');
  const isPdf = type.includes('pdf');

  const footer = (
    <>
      {url && (
        <a className="btn btn-primary" href={url} download={doc.originalName || 'document'}>
          <Icon className="bi bi-download me-1" />Download
        </a>
      )}
      <button type="button" className="btn btn-light" onClick={onClose}>Close</button>
    </>
  );

  return (
    <Modal show title={doc.originalName || 'Document'} onClose={onClose} size="lg" footer={footer}>
      {error && <div className="alert alert-danger" role="alert">{error}</div>}
      {!error && !url && (
        <div className="text-center py-5 text-muted-hh">
          <span className="spinner-border spinner-border-sm me-2" />Loading…
        </div>
      )}
      {url && isImage && (
        <img src={url} alt={doc.originalName || 'Document'} className="img-fluid d-block mx-auto" />
      )}
      {url && isPdf && (
        <iframe src={url} title={doc.originalName || 'Document'} className="w-100 border-0" style={{ height: '70vh' }} />
      )}
      {url && !isImage && !isPdf && (
        <p className="text-muted-hh mb-0">
          This file cannot be shown here. Download it to open it on your computer.
        </p>
      )}
    </Modal>
  );
}
