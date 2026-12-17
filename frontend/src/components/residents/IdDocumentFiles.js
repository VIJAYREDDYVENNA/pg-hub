import { useRef, useState } from 'react';
import Icon from '../common/Icon';
import DocumentViewer from '../common/DocumentViewer';
import { residentApi } from '../../services/endpoints';
import { errorMessage } from '../../services/apiClient';
import { useToast } from '../../context/ToastContext';
import { dateTime } from '../../utils/format';

const CATEGORY = 'ID_PROOF';
const size = (b) => (b > 1048576 ? `${(b / 1048576).toFixed(1)} MB` : `${Math.max(1, Math.round(b / 1024))} KB`);
const icon = (t = '') => (t.includes('pdf') ? 'bi-file-earmark-pdf' : t.startsWith('image/') ? 'bi-file-earmark-image' : 'bi-file-earmark');

/**
 * The scan that goes with the ID number typed just above it: upload, look at it, download it, all
 * without leaving the form.
 *
 * On a resident who does not exist yet there is nothing to upload to, so the chosen file is held and
 * the page uploads it the moment the resident is created - `pendingFile` is that file, owned by the
 * form so its save can finish the job. On an existing resident the upload happens straight away,
 * because waiting for a save that may never come would quietly lose the file.
 */
export default function IdDocumentFiles({
  residentId, documents, onUploaded, pendingFile, setPendingFile, canManage = true,
}) {
  const { notify } = useToast();
  const [busy, setBusy] = useState(false);
  const [viewing, setViewing] = useState(null);
  const inputRef = useRef(null);
  const docs = (documents || []).filter((d) => d.category === CATEGORY);

  const clearInput = () => { if (inputRef.current) inputRef.current.value = ''; };

  const choose = async (e) => {
    const file = e.target.files?.[0] || null;
    if (!file) { setPendingFile?.(null); return; }
    if (!residentId) { setPendingFile?.(file); return; }
    setBusy(true);
    try {
      await residentApi.uploadDocument(residentId, file, CATEGORY);
      notify('ID document uploaded.');
      clearInput();
      await onUploaded?.();
    } catch (ex) {
      notify(errorMessage(ex), 'danger');
      clearInput();
    } finally { setBusy(false); }
  };

  return (
    <div className="col-12">
      {docs.length > 0 && (
        <div className="mb-2">
          {docs.map((d) => (
            <div className="hh-feed-item" key={d.id}>
              <div className="hh-feed-icon bg-primary-light text-primary-hh">
                <Icon className={`bi ${icon(d.contentType)}`} aria-hidden="true" />
              </div>
              <div className="min-w-0 flex-grow-1">
                <div className="fw-semibold text-truncate">{d.originalName}</div>
                <div className="small text-muted-hh">{size(d.sizeBytes)} · {dateTime(d.createdAt)}</div>
              </div>
              <button type="button" className="btn btn-sm btn-light" onClick={() => setViewing(d)}>
                <Icon className="bi bi-eye me-1" />View
              </button>
            </div>
          ))}
        </div>
      )}

      {canManage && (
        <div className="mb-3">
          <label className="form-label" htmlFor="id-doc-file">
            {docs.length ? 'Upload another scan' : 'Upload a scan (PDF or image)'}
          </label>
          <input id="id-doc-file" ref={inputRef} type="file" className="form-control"
            accept="application/pdf,image/*" disabled={busy} onChange={choose} />
          <div className="form-text">
            {busy ? 'Uploading…'
              : pendingFile ? `${pendingFile.name} will be uploaded when you save.`
                : residentId ? 'Added as soon as you choose it. More papers go on the resident’s profile.'
                  : 'Choose it now and it is uploaded as soon as the resident is saved.'}
          </div>
        </div>
      )}

      {viewing && <DocumentViewer doc={viewing} onClose={() => setViewing(null)} />}
    </div>
  );
}
