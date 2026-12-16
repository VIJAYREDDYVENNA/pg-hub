import { useState } from 'react';
import { useForm } from 'react-hook-form';
import useApi from '../../hooks/useApi';
import { documentRequirementApi } from '../../services/endpoints';
import { AsyncContent, EmptyState } from '../common/States';
import Icon from '../common/Icon';
import { CATEGORIES } from '../residents/DocumentsTab';
import { useAuth } from '../../context/AuthContext';
import { useHostels } from '../../context/HostelContext';
import { useToast } from '../../context/ToastContext';
import { errorMessage } from '../../services/apiClient';

const ALL_HOSTELS = '';

/**
 * The owner's "every resident must give us these" checklist.
 *
 * A line with no hostel applies to every hostel of the account, which only the owner may set: a manager
 * granted one hostel must not be able to impose a requirement on all of them. The server enforces that;
 * this only keeps the option out of reach so the refusal is not a surprise.
 *
 * Requirements are retired rather than deleted, because existing requests point back at them.
 */
export default function DocumentChecklistCard() {
  const { can, isOwner } = useAuth();
  const { notify } = useToast();
  const [adding, setAdding] = useState(false);
  // HostelContext defaults to null, so this has to cope with being rendered outside the provider.
  const { hostels } = useHostels() || {};
  const reqs = useApi(() => documentRequirementApi.list(), []);
  const editable = can('SETTINGS_MANAGE');

  const hostelName = (id) => hostels?.find((h) => String(h.id) === String(id))?.name || `Hostel ${id}`;

  const toggle = async (q) => {
    try {
      await (q.active ? documentRequirementApi.retire(q.id) : documentRequirementApi.restore(q.id));
      notify(q.active ? 'Retired. New residents will not be asked for it.' : 'Restored.');
      reqs.reload();
    } catch (e) {
      notify(errorMessage(e), 'danger');
    }
  };

  return (
    <section className="hh-card mb-3">
      <div className="d-flex justify-content-between align-items-center mb-3 gap-2">
        <h2 className="hh-card-title mb-0">
          <Icon className="bi bi-clipboard-check me-2 text-primary-hh" />Required documents
        </h2>
        {editable && !adding && (
          <button type="button" className="btn btn-sm btn-outline-primary" onClick={() => setAdding(true)}>
            <Icon className="bi bi-plus-lg me-1" />Add
          </button>
        )}
      </div>

      <p className="small text-muted-hh">
        Every resident is asked for these in the resident app. Add a hostel to ask only there.
      </p>

      {adding && (
        <AddForm
          hostels={hostels || []}
          isOwner={isOwner}
          notify={notify}
          onClose={() => setAdding(false)}
          onDone={() => { setAdding(false); notify('Added. Residents will be asked for it.'); reqs.reload(); }}
        />
      )}

      <AsyncContent loading={reqs.loading} error={reqs.error} onRetry={reqs.reload}>
        {reqs.data?.length === 0 ? (
          <EmptyState icon="bi-clipboard" title="No required documents"
            message="Nothing is asked of residents automatically. You can still ask individuals from their profile." />
        ) : (
          <div>
            {reqs.data?.map((q) => (
              <div className="hh-feed-item" key={q.id}>
                <div className="hh-feed-icon bg-primary-light text-primary-hh">
                  <Icon className="bi bi-file-earmark-text" aria-hidden="true" />
                </div>
                <div className="min-w-0 flex-grow-1">
                  <div className={`fw-semibold text-truncate ${q.active ? '' : 'text-muted-hh text-decoration-line-through'}`}>
                    {q.label}
                  </div>
                  <div className="small text-muted-hh text-truncate">
                    {CATEGORIES.find((c) => c.value === q.docType)?.label || q.docType}
                    {' · '}
                    {q.hostelId == null ? 'All hostels' : hostelName(q.hostelId)}
                    {q.note ? ` · ${q.note}` : ''}
                  </div>
                </div>
                {editable && (
                  <button type="button" className="btn btn-sm btn-link p-0" onClick={() => toggle(q)}>
                    {q.active ? 'Retire' : 'Restore'}
                  </button>
                )}
              </div>
            ))}
          </div>
        )}
      </AsyncContent>
    </section>
  );
}

function AddForm({ hostels, isOwner, onClose, onDone, notify }) {
  const { register, handleSubmit, formState: { errors, isSubmitting } } = useForm({
    // A manager cannot set an all-hostels requirement, so start them on a real hostel.
    defaultValues: { docType: 'ID_PROOF', label: '', note: '', hostelId: isOwner ? ALL_HOSTELS : '' },
  });

  const submit = async (values) => {
    try {
      await documentRequirementApi.create({
        ...values,
        hostelId: values.hostelId === ALL_HOSTELS ? null : Number(values.hostelId),
      });
      onDone();
    } catch (e) {
      notify(errorMessage(e), 'danger');
    }
  };

  return (
    <form className="row g-2 align-items-end mb-3" onSubmit={handleSubmit(submit)} noValidate>
      <div className="col-12 col-md-4">
        <label className="form-label" htmlFor="rq-label">Document</label>
        <input id="rq-label" className={`form-control ${errors.label ? 'is-invalid' : ''}`}
          placeholder="Aadhaar card (front and back)" maxLength={100}
          {...register('label', { required: 'Say what you need' })} />
        {errors.label && <div className="invalid-feedback d-block">{errors.label.message}</div>}
      </div>
      <div className="col-6 col-md-3">
        <label className="form-label" htmlFor="rq-type">Category</label>
        <select id="rq-type" className="form-select" {...register('docType')}>
          {CATEGORIES.map((c) => <option key={c.value} value={c.value}>{c.label}</option>)}
        </select>
      </div>
      <div className="col-6 col-md-3">
        <label className="form-label" htmlFor="rq-hostel">Applies to</label>
        <select id="rq-hostel" className={`form-select ${errors.hostelId ? 'is-invalid' : ''}`}
          {...register('hostelId', { required: isOwner ? false : 'Choose a hostel' })}>
          {isOwner && <option value={ALL_HOSTELS}>All hostels</option>}
          {!isOwner && <option value="">Choose a hostel…</option>}
          {hostels.map((h) => <option key={h.id} value={h.id}>{h.name}</option>)}
        </select>
        {errors.hostelId && <div className="invalid-feedback d-block">{errors.hostelId.message}</div>}
      </div>
      <div className="col-12 col-md-2 d-flex gap-2">
        <button type="submit" className="btn btn-primary flex-grow-1" disabled={isSubmitting}>
          {isSubmitting ? '…' : 'Add'}
        </button>
        <button type="button" className="btn btn-light" onClick={onClose}>Cancel</button>
      </div>
      <div className="col-12">
        <input className="form-control form-control-sm" placeholder="Note for the resident (optional)"
          maxLength={500} aria-label="Note for the resident" {...register('note')} />
      </div>
    </form>
  );
}
