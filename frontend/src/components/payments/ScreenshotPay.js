import { useState } from 'react';
import { PROOF_METHODS, PROOF_STATUS } from '@hostelhub/shared/status';
import useApi from '../../hooks/useApi';
import { residentPortalApi } from '../../services/endpoints';
import { errorMessage } from '../../services/apiClient';
import AuthImage from '../common/AuthImage';
import StatusBadge from '../common/StatusBadge';
import { money } from '../../utils/format';

/** Pay the hostel directly, then send the screenshot. Nothing is marked paid until the hostel accepts it. */
export default function ScreenshotPay({ invoice, proofs, onSent }) {
  const info = useApi(() => residentPortalApi.payTo(invoice.id), [invoice.id]);
  const [form, setForm] = useState({ amount: String(invoice.balance), method: 'UPI', reference: '' });
  const [file, setFile] = useState(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState(null);
  const latest = (proofs || []).find((p) => p.invoiceId === invoice.id);
  const set = (key) => (e) => setForm((f) => ({ ...f, [key]: e.target.value }));

  const send = async (e) => {
    e.preventDefault();
    if (!file) { setError('Choose the screenshot of your payment'); return; }
    setBusy(true);
    setError(null);
    try {
      await residentPortalApi.submitProof(invoice.id, file, form);
      onSent();
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setBusy(false);
    }
  };

  if (latest?.status === 'PENDING') {
    return (
      <div className="alert alert-warning mb-0">
        Your screenshot for {money(latest.amount)} is waiting for the hostel to check it.
      </div>
    );
  }
  const { upi, bank, instructions, note } = info.data || {};
  return (
    <form onSubmit={send}>
      {latest?.status === 'REJECTED' && (
        <div className="alert alert-danger">
          <StatusBadge map={PROOF_STATUS} value={latest.status} /> {latest.reviewNote}
        </div>
      )}
      {info.error && <div className="alert alert-danger">{errorMessage(info.error)}</div>}
      {upi && (
        <div className="mb-2">
          <div>UPI ID: <strong className="user-select-all">{upi.upiId}</strong> ({upi.payeeName})</div>
          {upi.hasQr && (
            <AuthImage src={`/api${residentPortalApi.qrPath(invoice.id)}`} alt="UPI QR code"
              className="img-fluid mt-2" style={{ maxWidth: 220 }} />
          )}
        </div>
      )}
      {bank && (
        <div className="mb-2 small">
          {bank.accountHolder}, {bank.bankName} {bank.branch}<br />
          A/c <strong className="user-select-all">{bank.accountNumber}</strong>, IFSC {bank.ifsc}
        </div>
      )}
      {info.data && !upi && !bank && (
        <p className="text-muted">Ask the hostel for its UPI ID or bank details.</p>
      )}
      {instructions && <p className="small">{instructions}</p>}
      {note && <p className="small text-muted">{note}</p>}
      {error && <div className="alert alert-danger" role="alert">{error}</div>}
      <label className="form-label" htmlFor="proof-amount">Amount paid (₹)</label>
      <input id="proof-amount" type="number" min="1" step="0.01" max={invoice.balance} required
        className="form-control mb-2" value={form.amount} onChange={set('amount')} />
      <label className="form-label" htmlFor="proof-method">Paid by</label>
      <select id="proof-method" className="form-select mb-2" value={form.method} onChange={set('method')}>
        {PROOF_METHODS.map((m) => <option key={m.value} value={m.value}>{m.label}</option>)}
      </select>
      <label className="form-label" htmlFor="proof-ref">Transaction reference / UTR (optional)</label>
      <input id="proof-ref" className="form-control mb-2" maxLength={100} value={form.reference}
        onChange={set('reference')} />
      <label className="form-label" htmlFor="proof-file">Screenshot</label>
      <input id="proof-file" type="file" accept="image/png,image/jpeg,image/webp" className="form-control mb-3"
        onChange={(e) => setFile(e.target.files[0] || null)} />
      <button type="submit" className="btn btn-primary w-100" disabled={busy}>
        {busy ? 'Sending…' : 'Send for checking'}
      </button>
    </form>
  );
}
