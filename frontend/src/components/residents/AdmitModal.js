import { useEffect, useState } from 'react';
import Modal from '../common/Modal';
import Icon from '../common/Icon';
import BedPicker from './BedPicker';
import HostelFilter from '../common/HostelFilter';
import useApi from '../../hooks/useApi';
import useDebounce from '../../hooks/useDebounce';
import { AsyncContent } from '../common/States';
import { admissionApi, residentApi } from '../../services/endpoints';
import { errorMessage } from '../../services/apiClient';
import { useToast } from '../../context/ToastContext';
import { money, today } from '../../utils/format';

const MONEY = /^\d+(\.\d{1,2})?$/;
const CYCLES = [
  { value: 'MONTHLY', label: 'Monthly' },
  { value: 'QUARTERLY', label: 'Quarterly' },
  { value: 'HALF_YEARLY', label: 'Half-yearly' },
  { value: 'YEARLY', label: 'Yearly' },
  { value: 'CUSTOM', label: 'Every few months' },
];

/** Registered residents, newest first: the people who have somewhere to be put. */
function ResidentPicker({ selected, onSelect }) {
  const [q, setQ] = useState('');
  const term = useDebounce(q.trim(), 350);
  const { data, loading, error, reload } = useApi(
    () => residentApi.list({ status: 'REGISTERED', q: term || undefined, size: 20, sort: 'createdAt,desc' }),
    [term],
  );
  const rows = data?.content || [];

  return (
    <>
      <div className="hh-search mb-2" style={{ maxWidth: 320 }}>
        <Icon className="bi bi-search" aria-hidden="true" />
        <input type="search" className="form-control" placeholder="Search name or mobile"
          aria-label="Search registered residents" value={q} onChange={(e) => setQ(e.target.value)} />
      </div>
      <AsyncContent loading={loading} error={error} onRetry={reload} compact empty={data && rows.length === 0}
        emptyProps={{
          icon: 'bi-person-x',
          title: q ? 'No registered resident matches' : 'Nobody is waiting for a bed',
          message: 'Only residents who are registered but not yet in a bed can be admitted.',
        }}>
        <div className="row g-2">
          {rows.map((r) => {
            const active = selected?.id === r.id;
            return (
              <div className="col-12 col-sm-6" key={r.id}>
                <button type="button" aria-pressed={active}
                  className={`hh-list-card h-100 mb-0 w-100 text-start ${active ? 'border-primary' : ''}`}
                  onClick={() => onSelect(r)}>
                  <div className="d-flex justify-content-between align-items-start gap-2">
                    <div className="min-w-0">
                      <div className="fw-bold text-truncate">{r.fullName}</div>
                      <div className="small text-muted-hh">{r.mobile} · {r.hostelName}</div>
                    </div>
                    <Icon className={`bi ${active ? 'bi-check-circle-fill text-primary-hh' : 'bi-circle text-muted-hh'}`} aria-hidden="true" />
                  </div>
                </button>
              </div>
            );
          })}
        </div>
      </AsyncContent>
    </>
  );
}

/**
 * Puts a resident in a bed, from whichever end the work started: the resident's profile, where the
 * bed is still open, or a free bed in a room, where the resident is. Everything else about the stay -
 * the dates, rent, deposit and billing cycle - is the same conversation either way, so it is one
 * dialog with one of its two ends already filled in.
 *
 * `resident` fixes the person, `bed` fixes the bed ({ id, label, roomNumber, rent, deposit, hostelId });
 * whichever is missing is chosen here. The rent and deposit start from what the room charges and can
 * be overridden for this stay, which is how a concession is recorded without touching the room.
 */
export default function AdmitModal({ show, resident, bed, onClose, onDone }) {
  const { notify } = useToast();
  const [who, setWho] = useState(null);
  const [hostelId, setHostelId] = useState(null);
  const [pick, setPick] = useState(null);
  const [admissionDate, setAdmissionDate] = useState(today());
  const [expectedCheckoutDate, setCheckoutDate] = useState('');
  const [checkoutConfirmed, setConfirmed] = useState(false);
  const [monthlyRent, setRent] = useState('');
  const [securityDeposit, setDeposit] = useState('');
  const [billingCycle, setCycle] = useState('MONTHLY');
  const [cycleMonths, setCycleMonths] = useState(2);
  const [notes, setNotes] = useState('');
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState(null);

  useEffect(() => {
    if (!show) return;
    setWho(resident || null);
    setHostelId(resident?.hostelId || bed?.hostelId || null);
    setPick(bed ? { bed: { id: bed.id, label: bed.label, rent: bed.rent }, room: { roomNumber: bed.roomNumber } } : null);
    setAdmissionDate(today());
    setCheckoutDate(''); setConfirmed(false);
    setRent(bed?.rent != null ? String(bed.rent) : '');
    setDeposit(bed?.deposit != null ? String(bed.deposit) : '');
    setCycle('MONTHLY'); setCycleMonths(2); setNotes(''); setErr(null); setBusy(false);
  }, [show, resident, bed]);

  // Choosing a bed brings that room's price with it, so the usual case needs no typing.
  const choose = (p) => {
    setPick(p);
    setRent(p.bed.rent != null ? String(p.bed.rent) : '');
    setDeposit(p.room.securityDeposit != null ? String(p.room.securityDeposit) : '');
  };

  const submit = async () => {
    if (!who) { setErr('Choose the resident to admit.'); return; }
    if (!pick) { setErr('Choose a free bed.'); return; }
    if (!admissionDate) { setErr('Enter the admission date.'); return; }
    if (monthlyRent && !MONEY.test(monthlyRent.trim())) { setErr('Enter a valid monthly rent.'); return; }
    if (securityDeposit && !MONEY.test(securityDeposit.trim())) { setErr('Enter a valid security deposit.'); return; }
    if (expectedCheckoutDate && expectedCheckoutDate <= admissionDate) {
      setErr('The expected checkout date must be after the admission date.'); return;
    }
    setBusy(true); setErr(null);
    try {
      await admissionApi.admit({
        residentId: who.id,
        bedId: pick.bed.id,
        admissionDate,
        expectedCheckoutDate: expectedCheckoutDate || null,
        checkoutConfirmed: !!expectedCheckoutDate && checkoutConfirmed,
        monthlyRent: monthlyRent.trim() || null,
        securityDeposit: securityDeposit.trim() || null,
        billingCycle,
        cycleMonths: billingCycle === 'CUSTOM' ? Number(cycleMonths) : null,
        notes: notes.trim() || null,
        sendWhatsApp: !!who.whatsappOptIn,
      });
      notify(`${who.fullName} is in room ${pick.room.roomNumber}, bed ${pick.bed.label}.`);
      onDone?.();
    } catch (e) {
      const fe = e?.response?.data?.fieldErrors;
      setErr(fe && Object.keys(fe).length ? Object.values(fe).join(' ') : errorMessage(e));
      // Someone else took the bed in the meantime: make them pick again rather than retry into a 409.
      if (e?.response?.status === 409 && !bed) setPick(null);
    } finally { setBusy(false); }
  };

  const ready = !!who && !!pick;
  return (
    <Modal show={show} title="Admit to a bed" onClose={onClose} size="xl"
      footer={<>
        <button type="button" className="btn btn-light" onClick={onClose} disabled={busy}>Cancel</button>
        <button type="button" className="btn btn-primary" onClick={submit} disabled={busy || !ready}>
          {busy && <span className="spinner-border spinner-border-sm me-2" />}
          Admit{ready ? ` to ${pick.room.roomNumber}-${pick.bed.label}` : ''}
        </button>
      </>}>
      {err && <div className="alert alert-danger py-2" role="alert">{err}</div>}

      <h6 className="fw-bold">Resident</h6>
      {resident ? (
        <p className="mb-3"><strong>{resident.fullName}</strong>{resident.mobile ? ` · ${resident.mobile}` : ''}</p>
      ) : (
        <div className="mb-3"><ResidentPicker selected={who} onSelect={setWho} /></div>
      )}

      <h6 className="fw-bold">Bed</h6>
      {bed ? (
        <p className="mb-3">
          <strong>Room {bed.roomNumber} · Bed {bed.label}</strong>
          {bed.rent != null && <span className="text-muted-hh"> · {money(bed.rent)} / month</span>}
        </p>
      ) : (
        <div className="mb-3">
          <div className="row g-3 mb-2">
            <div className="col-md-4">
              <label className="form-label" htmlFor="ad-hostel">Hostel</label>
              <HostelFilter id="ad-hostel" allowAll={false} value={hostelId} onChange={(id) => { setHostelId(id); setPick(null); }} />
            </div>
          </div>
          <BedPicker hostelId={hostelId} selectedBedId={pick?.bed.id} onSelect={choose} />
        </div>
      )}

      <h6 className="fw-bold">Stay</h6>
      <div className="row g-3">
        <div className="col-6 col-md-3">
          <label className="form-label" htmlFor="ad-date">Admission date</label>
          <input id="ad-date" type="date" className="form-control" value={admissionDate} max={today()}
            onChange={(e) => setAdmissionDate(e.target.value)} />
          <div className="form-text">A future date needs a booking instead.</div>
        </div>
        <div className="col-6 col-md-3">
          <label className="form-label" htmlFor="ad-checkout">Expected checkout</label>
          <input id="ad-checkout" type="date" className="form-control" value={expectedCheckoutDate} min={admissionDate}
            onChange={(e) => setCheckoutDate(e.target.value)} />
          {expectedCheckoutDate && (
            <div className="form-check mt-1">
              <input className="form-check-input" type="checkbox" id="ad-confirmed" checked={checkoutConfirmed}
                onChange={(e) => setConfirmed(e.target.checked)} />
              <label className="form-check-label small" htmlFor="ad-confirmed">The resident has confirmed this date</label>
            </div>
          )}
        </div>
        <div className="col-6 col-md-3">
          <label className="form-label" htmlFor="ad-rent">Monthly rent (₹)</label>
          <input id="ad-rent" className="form-control" inputMode="decimal" value={monthlyRent}
            onChange={(e) => setRent(e.target.value)} />
        </div>
        <div className="col-6 col-md-3">
          <label className="form-label" htmlFor="ad-deposit">Security deposit (₹)</label>
          <input id="ad-deposit" className="form-control" inputMode="decimal" value={securityDeposit}
            onChange={(e) => setDeposit(e.target.value)} />
        </div>
        <div className="col-6 col-md-3">
          <label className="form-label" htmlFor="ad-cycle">Billing cycle</label>
          <select id="ad-cycle" className="form-select" value={billingCycle} onChange={(e) => setCycle(e.target.value)}>
            {CYCLES.map((c) => <option key={c.value} value={c.value}>{c.label}</option>)}
          </select>
        </div>
        {billingCycle === 'CUSTOM' && (
          <div className="col-6 col-md-3">
            <label className="form-label" htmlFor="ad-months">Months per bill</label>
            <input id="ad-months" type="number" min={1} max={12} className="form-control" value={cycleMonths}
              onChange={(e) => setCycleMonths(e.target.value)} />
          </div>
        )}
        <div className="col-12">
          <label className="form-label" htmlFor="ad-notes">Notes (optional)</label>
          <input id="ad-notes" className="form-control" maxLength={1000} value={notes}
            onChange={(e) => setNotes(e.target.value)} placeholder="Anything worth recording about this stay" />
        </div>
      </div>
      <p className="form-text mb-0">
        The deposit and first rent invoice are raised on admitting. Collect any advance from Payments afterwards.
      </p>
    </Modal>
  );
}
