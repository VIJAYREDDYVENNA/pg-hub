import { useState } from 'react';
import useApi from '../../hooks/useApi';
import { vacateApi } from '../../services/endpoints';
import { errorMessage } from '../../services/apiClient';
import { useAuth } from '../../context/AuthContext';
import { useToast } from '../../context/ToastContext';
import { AsyncContent } from '../common/States';
import Modal from '../common/Modal';
import Icon from '../common/Icon';
import { date, isoDate } from '../../utils/format';

/**
 * Residents' leaving requests, shown above the forecast because approving one is what puts a bed into
 * it: approval writes the expected checkout date onto the admission, which is the forecast's only input.
 */
export default function LeavingRequestsPanel({ hostelId, onChanged }) {
  const { can } = useAuth();
  const { notify } = useToast();
  const [reviewing, setReviewing] = useState(null);
  const { data, loading, error, reload } = useApi(
    () => vacateApi.list({ hostelId, status: 'PENDING' }), [hostelId]);

  const mayDecide = can('RESIDENT_MANAGE');
  const done = (message) => {
    setReviewing(null);
    notify(message, 'success');
    reload();
    onChanged?.();
  };

  if (!loading && !error && !data?.length) return null;

  return (
    <section className="hh-card mb-3">
      <div className="hh-card-header">
        <h2 className="hh-card-title">
          <Icon className="bi bi-box-arrow-right me-2 text-primary-hh" />
          Leaving requests
          {data?.length ? <span className="badge hh-badge hh-badge-soon ms-2">{data.length}</span> : null}
        </h2>
      </div>
      <AsyncContent loading={loading} error={error} onRetry={reload} compact>
        {data?.map((v) => (
          <div key={v.id} className="hh-list-card">
            <div className="d-flex justify-content-between flex-wrap gap-2">
              <div>
                <div className="fw-semibold">
                  {v.residentName}
                  {v.shortNotice && (
                    <span className="badge hh-badge hh-badge-danger ms-2">
                      <Icon className="bi bi-exclamation-triangle me-1" />
                      {v.noticeDaysGiven} days&apos; notice (expects {v.noticePeriodDays})
                    </span>
                  )}
                </div>
                <div className="small text-muted-hh">
                  {v.hostelName}
                  {v.roomNumber ? ` · Room ${v.roomNumber}` : ''}
                  {v.bedLabel ? ` · Bed ${v.bedLabel}` : ''}
                </div>
                <div className="small mt-1">
                  Wants to leave on <strong>{date(v.requestedCheckoutDate)}</strong>
                </div>
                {v.reason && <div className="small text-muted-hh mt-1">“{v.reason}”</div>}
              </div>
              {mayDecide && (
                <div className="d-flex flex-wrap gap-2 align-self-center no-print">
                  <button type="button" className="btn btn-sm btn-outline-primary"
                    onClick={() => setReviewing({ ...v, action: 'approve' })}>Approve</button>
                  <button type="button" className="btn btn-sm btn-light"
                    onClick={() => setReviewing({ ...v, action: 'reject' })}>Reject</button>
                </div>
              )}
            </div>
          </div>
        ))}
      </AsyncContent>

      {reviewing && (
        <ReviewModal request={reviewing} notify={notify} onClose={() => setReviewing(null)} onDone={done} />
      )}
    </section>
  );
}

function ReviewModal({ request, onClose, onDone, notify }) {
  const approving = request.action === 'approve';
  const [checkoutDate, setCheckoutDate] = useState(isoDate(request.requestedCheckoutDate));
  const [notes, setNotes] = useState('');
  const [busy, setBusy] = useState(false);

  const submit = async (e) => {
    e.preventDefault();
    setBusy(true);
    try {
      if (approving) {
        await vacateApi.approve(request.id, { checkoutDate, notes });
        onDone(`${request.residentName} is expected to leave on ${date(checkoutDate)}.`);
      } else {
        await vacateApi.reject(request.id, { notes });
        onDone(`${request.residentName}'s request was rejected.`);
      }
    } catch (err) {
      notify(errorMessage(err), 'danger');
    } finally {
      setBusy(false);
    }
  };

  return (
    <Modal show title={approving ? 'Approve leaving request' : 'Reject leaving request'} onClose={onClose}>
      <form onSubmit={submit} noValidate>
        {approving ? (
          <>
            <div className="mb-3">
              <label className="form-label" htmlFor="checkoutDate">Agreed last day</label>
              <input id="checkoutDate" type="date" className="form-control" value={checkoutDate}
                onChange={(e) => setCheckoutDate(e.target.value)} required />
              <div className="form-text">
                The bed will show as becoming free on this date. The actual checkout, deposit and final
                dues are still done from the resident&apos;s profile on the day.
              </div>
            </div>
            {request.shortNotice && (
              <div className="alert alert-warning py-2 small">
                This is {request.noticeDaysGiven} days&apos; notice, less than the {request.noticePeriodDays} days
                you ask for. You can still approve it, or agree a later date above.
              </div>
            )}
          </>
        ) : (
          <p className="small text-muted-hh">
            The resident will see that this was rejected. Nothing on their stay changes.
          </p>
        )}
        <div className="mb-3">
          <label className="form-label" htmlFor="notes">Note for the resident (optional)</label>
          <textarea id="notes" className="form-control" rows={3} maxLength={1000}
            value={notes} onChange={(e) => setNotes(e.target.value)} />
        </div>
        <button className={`btn w-100 ${approving ? 'btn-primary' : 'btn-outline-danger'}`} disabled={busy}>
          {busy ? 'Saving…' : approving ? 'Approve' : 'Reject'}
        </button>
      </form>
    </Modal>
  );
}
