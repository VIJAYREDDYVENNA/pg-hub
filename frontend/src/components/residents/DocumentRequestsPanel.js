import { useState } from 'react';
import { useForm } from 'react-hook-form';
import useApi from '../../hooks/useApi';
import { documentRequestApi } from '../../services/endpoints';
import { AsyncContent, EmptyState } from '../common/States';
import StatusBadge from '../common/StatusBadge';
import ConfirmDialog from '../common/ConfirmDialog';
import Icon from '../common/Icon';
import { useAuth } from '../../context/AuthContext';
import { useToast } from '../../context/ToastContext';
import { errorMessage, openFile } from '../../services/apiClient';
import { dateTime } from '../../utils/format';

/**
 * Ask one resident for a paper, and see what they have sent.
 *
 * Rows come from the owner's required-documents checklist (Settings) as well as from the one-off asks
 * made here; the two are told apart by `requirementId`. Nothing is verified - a resident's upload
 * completes the request, and staff who want a better copy ask again.
 */
export default function DocumentRequestsPanel({ resident, categories, onChanged }) {
  const { can } = useAuth();
  const { notify } = useToast();
  const [asking, setAsking] = useState(false);
  const [cancelling, setCancelling] = useState(null);
  const reqs = useApi(() => documentRequestApi.list({ residentId: resident.id }), [resident.id]);

  const open = reqs.data?.filter((d) => d.status === 'REQUESTED') || [];
  const done = reqs.data?.filter((d) => d.status === 'SUBMITTED') || [];

  const cancel = async () => {
    try {
      await documentRequestApi.cancel(cancelling.id);
      notify('Request withdrawn.');
      reqs.reload();
    } catch (e) {
      notify(errorMessage(e), 'danger');
    } finally { setCancelling(null); }
  };

  const view = async (d) => {
    try { await openFile(`/files/${d.fileId}`); } catch (e) {
      notify(errorMessage(e, 'Could not open the file.'), 'danger');
    }
  };

  return (
    <section className="hh-card mb-3">
      <div className="d-flex justify-content-between align-items-center mb-3 gap-2">
        <h2 className="hh-card-title mb-0">
          <Icon className="bi bi-clipboard-check me-2 text-primary-hh" />Requested from the resident
        </h2>
        {can('RESIDENT_MANAGE') && !asking && (
          <button type="button" className="btn btn-sm btn-outline-primary no-print"
            onClick={() => setAsking(true)}>
            <Icon className="bi bi-plus-lg me-1" />Ask for a document
          </button>
        )}
      </div>

      {asking && (
        <AskForm
          categories={categories}
          residentId={resident.id}
          notify={notify}
          onClose={() => setAsking(false)}
          onDone={() => { setAsking(false); notify('The resident will see this when they sign in.'); reqs.reload(); }}
        />
      )}

      <AsyncContent loading={reqs.loading} error={reqs.error} onRetry={reqs.reload}>
        {open.length === 0 && done.length === 0 ? (
          <EmptyState icon="bi-clipboard" title="Nothing requested"
            message="Ask for a document here, or set a checklist in Settings so every resident is asked automatically." />
        ) : (
          <div>
            {[...open, ...done].map((d) => (
              <div className="hh-feed-item" key={d.id}>
                <div className={`hh-feed-icon ${d.status === 'SUBMITTED' ? 'bg-success-light text-success' : 'bg-primary-light text-primary-hh'}`}>
                  <Icon className={`bi ${d.status === 'SUBMITTED' ? 'bi-check2' : 'bi-hourglass-split'}`} aria-hidden="true" />
                </div>
                <div className="min-w-0 flex-grow-1">
                  <div className="fw-semibold text-truncate">
                    {d.label}
                    {d.requirementId == null && (
                      <span className="badge bg-light text-muted-hh ms-2 fw-normal">one-off</span>
                    )}
                  </div>
                  <div className="small text-muted-hh text-truncate">
                    {d.status === 'SUBMITTED'
                      ? `${d.fileName} · sent ${dateTime(d.submittedAt)}`
                      : d.note || `Asked ${dateTime(d.createdAt)}`}
                  </div>
                </div>
                <div className="d-flex align-items-center gap-2 no-print">
                  <StatusBadge value={d.status} />
                  {d.status === 'SUBMITTED' && d.fileId && (
                    <button type="button" className="btn btn-sm btn-light" onClick={() => view(d)}>
                      <Icon className="bi bi-box-arrow-up-right me-1" />Open
                    </button>
                  )}
                  {d.status === 'REQUESTED' && can('RESIDENT_MANAGE') && (
                    <button type="button" className="btn btn-sm btn-link text-danger p-0"
                      onClick={() => setCancelling(d)}>Withdraw</button>
                  )}
                </div>
              </div>
            ))}
          </div>
        )}
      </AsyncContent>

      <ConfirmDialog
        show={!!cancelling}
        title="Withdraw this request?"
        message={`The resident will no longer be asked for ${cancelling?.label || 'this document'}.`}
        confirmLabel="Withdraw"
        onConfirm={cancel}
        onClose={() => setCancelling(null)}
      />
    </section>
  );
}

function AskForm({ categories, residentId, onClose, onDone, notify }) {
  const { register, handleSubmit, formState: { errors, isSubmitting } } = useForm({
    defaultValues: { docType: 'ID_PROOF', label: '', note: '' },
  });

  const submit = async (values) => {
    try {
      await documentRequestApi.raise({ residentId, ...values });
      onDone();
    } catch (e) {
      notify(errorMessage(e), 'danger');
    }
  };

  return (
    <form className="row g-2 align-items-end mb-3 no-print" onSubmit={handleSubmit(submit)} noValidate>
      <div className="col-12 col-md-3">
        <label className="form-label" htmlFor="req-type">Category</label>
        <select id="req-type" className="form-select" {...register('docType')}>
          {categories.map((c) => <option key={c.value} value={c.value}>{c.label}</option>)}
        </select>
      </div>
      <div className="col-12 col-md-4">
        <label className="form-label" htmlFor="req-label">What to ask for</label>
        <input id="req-label" className={`form-control ${errors.label ? 'is-invalid' : ''}`}
          placeholder="Aadhaar card (front and back)" maxLength={100}
          {...register('label', { required: 'Say what you need' })} />
        {errors.label && <div className="invalid-feedback d-block">{errors.label.message}</div>}
      </div>
      <div className="col-12 col-md-3">
        <label className="form-label" htmlFor="req-note">Note (optional)</label>
        <input id="req-note" className="form-control" maxLength={500} {...register('note')} />
      </div>
      <div className="col-12 col-md-2 d-flex gap-2">
        <button type="submit" className="btn btn-primary flex-grow-1" disabled={isSubmitting}>
          {isSubmitting ? '…' : 'Ask'}
        </button>
        <button type="button" className="btn btn-light" onClick={onClose}>Cancel</button>
      </div>
    </form>
  );
}
