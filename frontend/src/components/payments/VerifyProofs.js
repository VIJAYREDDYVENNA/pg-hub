import { useState } from 'react';
import { PROOF_METHODS, PROOF_STATUS } from '@hostelhub/shared/status';
import useApi from '../../hooks/useApi';
import { paymentApi } from '../../services/endpoints';
import { errorMessage } from '../../services/apiClient';
import { useAuth } from '../../context/AuthContext';
import { useToast } from '../../context/ToastContext';
import AuthImage from '../common/AuthImage';
import Modal from '../common/Modal';
import StatusBadge from '../common/StatusBadge';
import { AsyncContent, EmptyState } from '../common/States';
import { date, money } from '../../utils/format';

const methodName = (value) => PROOF_METHODS.find((m) => m.value === value)?.label || value;

/** Screenshots from residents. Accepting one records the payment; rejecting one tells the resident why. */
export default function VerifyProofs({ onChanged }) {
  const { can } = useAuth();
  const { notify } = useToast();
  const proofs = useApi(() => paymentApi.proofs(), []);
  const [open, setOpen] = useState(null);
  const [note, setNote] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState(null);

  const show = (proof) => { setOpen(proof); setNote(''); setError(null); };

  const decide = async (action, message) => {
    setBusy(true);
    setError(null);
    try {
      await action();
      notify(message, 'success');
      setOpen(null);
      proofs.reload();
      onChanged?.();
    } catch (e) {
      setError(errorMessage(e));
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="card">
      <AsyncContent loading={proofs.loading} error={proofs.error} onRetry={proofs.reload}>
        {proofs.data?.length ? (
          <ul className="list-group list-group-flush">
            {proofs.data.map((p) => (
              <li key={p.id} className="list-group-item d-flex justify-content-between align-items-center gap-2 flex-wrap">
                <div>
                  <strong>{p.residentName} · {money(p.amount)}</strong>
                  <div className="small text-muted">
                    {p.invoiceNumber} · {p.hostelName} · {methodName(p.method)} · {date(p.createdAt)}
                  </div>
                </div>
                <div className="d-flex align-items-center gap-2">
                  <StatusBadge map={PROOF_STATUS} value={p.status} />
                  <button type="button" className="btn btn-sm btn-outline-primary" onClick={() => show(p)}>
                    {p.status === 'PENDING' ? 'Check' : 'View'}
                  </button>
                </div>
              </li>
            ))}
          </ul>
        ) : <EmptyState icon="bi-image" title="No screenshots to check" />}
      </AsyncContent>

      {open && (
        <Modal show title={`${open.residentName} · ${money(open.amount)}`} onClose={() => setOpen(null)}>
          <p className="small mb-2">
            {open.invoiceNumber} · {methodName(open.method)}{open.reference ? ` · Ref ${open.reference}` : ''}
          </p>
          <AuthImage src={`/api${paymentApi.proofFilePath(open.id)}`} alt="Payment screenshot"
            className="img-fluid d-block mx-auto mb-3" style={{ maxHeight: 420 }} />
          {open.reviewNote && <div className="alert alert-danger">{open.reviewNote}</div>}
          {error && <div className="alert alert-danger" role="alert">{error}</div>}
          {open.status === 'PENDING' && can('PAYMENT_COLLECT') && (
            <>
              <p className="small text-muted">Check your bank or UPI app for this money before accepting.</p>
              <button type="button" className="btn btn-success w-100 mb-3" disabled={busy}
                onClick={() => decide(() => paymentApi.approveProof(open.id), 'Payment recorded')}>
                Accept and record payment
              </button>
              <label className="form-label" htmlFor="proof-note">Reason for not accepting</label>
              <input id="proof-note" className="form-control mb-2" maxLength={500} value={note}
                onChange={(e) => setNote(e.target.value)} />
              <button type="button" className="btn btn-outline-danger w-100" disabled={busy || !note.trim()}
                onClick={() => decide(() => paymentApi.rejectProof(open.id, note), 'Resident told it was not accepted')}>
                Reject
              </button>
            </>
          )}
        </Modal>
      )}
    </div>
  );
}
