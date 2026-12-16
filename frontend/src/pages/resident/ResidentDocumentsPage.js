import { useRef, useState } from 'react';
import useApi from '../../hooks/useApi';
import { residentPortalApi } from '../../services/endpoints';
import { AsyncContent, EmptyState } from '../../components/common/States';
import ResidentPageHeader from '../../components/resident/ResidentPageHeader';
import Icon from '../../components/common/Icon';
import { useAuth } from '../../context/AuthContext';
import { useToast } from '../../context/ToastContext';
import { errorMessage, openFile } from '../../services/apiClient';
import { dateTime } from '../../utils/format';
import downscaleImage from '../../utils/imageDownscale';

const size = (b) => (b > 1048576 ? `${(b / 1048576).toFixed(1)} MB` : `${Math.max(1, Math.round(b / 1024))} KB`);
const icon = (t = '') => (t.includes('pdf') ? 'bi-file-earmark-pdf' : t.startsWith('image/') ? 'bi-file-earmark-image' : 'bi-file-earmark');

/**
 * What the hostel has asked the resident for, and what they have already sent.
 *
 * A resident only ever sees papers attached to one of their own request rows - never the hostel's whole
 * file on them, which also holds staff-authored documents.
 */
export default function ResidentDocumentsPage() {
  const { user } = useAuth();
  const { notify } = useToast();
  const docs = useApi(() => residentPortalApi.documents(), []);

  const asked = docs.data?.filter((d) => d.status === 'REQUESTED') || [];
  const sent = docs.data?.filter((d) => d.status === 'SUBMITTED') || [];
  const nothing = !docs.loading && !docs.error && asked.length === 0 && sent.length === 0;

  const open = async (d) => {
    try {
      await openFile(residentPortalApi.documentFileUrl(d.id));
    } catch (ex) {
      notify(errorMessage(ex, 'Could not open the file.'), 'danger');
    }
  };

  return (
    <>
      <ResidentPageHeader title="Documents"
        subtitle="Papers the hostel has asked for, and what you have already sent." />

      <AsyncContent loading={docs.loading} error={docs.error} onRetry={docs.reload}>
        {nothing ? (
          <section className="hh-res-card">
            <EmptyState icon="bi-folder2" title="Nothing to send"
              message="The hostel has not asked you for any documents." />
          </section>
        ) : (
          <div className="row g-3">
            {asked.length > 0 && (
              <div className="col-12 col-xl-6">
                <section className="hh-res-card h-100">
                  <div className="hh-res-card-head">
                    <h2>Asked for</h2>
                    <span className="hh-res-chip">{asked.length}</span>
                  </div>
                  {user?.readOnly ? (
                    <p className="small text-muted-hh">
                      Your stay has ended, so you can no longer send documents. Please contact the hostel.
                    </p>
                  ) : (
                    <p className="small text-muted-hh">
                      Take a photo or pick a PDF. Large photos are shrunk automatically.
                    </p>
                  )}
                  {asked.map((d) => (
                    <AskedRow key={d.id} doc={d} readOnly={user?.readOnly} notify={notify}
                      onDone={docs.reload} />
                  ))}
                </section>
              </div>
            )}

            {sent.length > 0 && (
              <div className="col-12 col-xl-6">
                <section className="hh-res-card h-100">
                  <div className="hh-res-card-head"><h2>Already sent</h2></div>
                  {sent.map((d) => (
                    <div className="hh-res-row" key={d.id}>
                      <div className="hh-res-chip-icon" data-tone="green">
                        <Icon className={`bi ${icon(d.contentType)}`} aria-hidden="true" />
                      </div>
                      <div className="min-w-0 flex-grow-1">
                        <div className="fw-semibold text-truncate">{d.label}</div>
                        <div className="small text-muted-hh text-truncate">
                          {d.fileName}{d.sizeBytes ? ` · ${size(d.sizeBytes)}` : ''}
                          {d.submittedAt ? ` · sent ${dateTime(d.submittedAt)}` : ''}
                        </div>
                      </div>
                      <div className="d-flex flex-column gap-1 align-items-end">
                        <button type="button" className="btn btn-sm btn-light" onClick={() => open(d)}>
                          <Icon className="bi bi-box-arrow-up-right me-1" />Open
                        </button>
                        {!user?.readOnly && (
                          <ReplaceButton doc={d} notify={notify} onDone={docs.reload} />
                        )}
                      </div>
                    </div>
                  ))}
                </section>
              </div>
            )}
          </div>
        )}
      </AsyncContent>
    </>
  );
}

/** Shared upload path: shrink a big photo, post it, report what happened. */
function useUpload(doc, notify, onDone) {
  const [busy, setBusy] = useState(false);
  const send = async (file) => {
    if (!file) return;
    setBusy(true);
    try {
      await residentPortalApi.uploadDocument(doc.id, await downscaleImage(file));
      notify('Sent. The hostel can see it now.', 'success');
      onDone();
    } catch (ex) {
      notify(errorMessage(ex), 'danger');
    } finally {
      setBusy(false);
    }
  };
  return { busy, send };
}

function AskedRow({ doc, readOnly, notify, onDone }) {
  const inputRef = useRef(null);
  const [file, setFile] = useState(null);
  const { busy, send } = useUpload(doc, notify, onDone);

  const submit = async (e) => {
    e.preventDefault();
    await send(file);
    setFile(null);
    if (inputRef.current) inputRef.current.value = '';
  };

  return (
    <div className="hh-res-row flex-wrap">
      <div className="min-w-0 flex-grow-1">
        <div className="fw-semibold">{doc.label}</div>
        {doc.note && <div className="small text-muted-hh">{doc.note}</div>}
      </div>
      {!readOnly && (
        <form className="d-flex gap-2 align-items-center flex-wrap mt-2 w-100" onSubmit={submit}>
          <input ref={inputRef} type="file" className="form-control form-control-sm flex-grow-1"
            accept="application/pdf,image/*"
            aria-label={`File for ${doc.label}`}
            onChange={(e) => setFile(e.target.files?.[0] || null)} />
          <button type="submit" className="btn btn-sm btn-primary" disabled={!file || busy}>
            {busy ? <span className="spinner-border spinner-border-sm me-2" /> : <Icon className="bi bi-upload me-1" />}
            Send
          </button>
        </form>
      )}
    </div>
  );
}

/** Lets a resident replace a scan the hostel cannot read, without staff having to ask again. */
function ReplaceButton({ doc, notify, onDone }) {
  const inputRef = useRef(null);
  const { busy, send } = useUpload(doc, notify, onDone);

  return (
    <>
      <input ref={inputRef} type="file" accept="application/pdf,image/*" hidden
        onChange={async (e) => {
          const picked = e.target.files?.[0];
          e.target.value = '';
          await send(picked);
        }} />
      <button type="button" className="btn btn-sm btn-link p-0" disabled={busy}
        onClick={() => inputRef.current?.click()}>
        {busy ? 'Sending…' : 'Replace'}
      </button>
    </>
  );
}
