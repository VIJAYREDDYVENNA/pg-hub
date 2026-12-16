import { useEffect, useState } from 'react';
import { useForm } from 'react-hook-form';
import Modal from '../common/Modal';
import FormField, { applyServerErrors } from '../common/FormField';
import HostelFilter from '../common/HostelFilter';
import BedPicker from './BedPicker';
import Icon from '../common/Icon';
import { admissionApi } from '../../services/endpoints';
import { errorMessage } from '../../services/apiClient';
import { useToast } from '../../context/ToastContext';
import { addDays, date, money, placeLine, today } from '../../utils/format';

const MONEY_RULE = { pattern: { value: /^\d+(\.\d{1,2})?$/, message: 'Enter an amount like 5000 or 5000.50' } };

/** Edit expected checkout / confirmation / rent / notes of an active admission. */
export function EditAdmissionModal({ admission, onClose, onDone }) {
  const { notify } = useToast();
  const [formError, setFormError] = useState(null);
  const { register, handleSubmit, reset, setError, formState: { errors, isSubmitting } } = useForm();

  useEffect(() => {
    if (admission) {
      reset({ expectedCheckoutDate: admission.expectedCheckoutDate || '', checkoutConfirmed: !!admission.checkoutConfirmed,
        monthlyRent: admission.monthlyRent ?? '', notes: admission.notes || '' });
      setFormError(null);
    }
  }, [admission, reset]);

  const submit = async (v) => {
    setFormError(null);
    try {
      await admissionApi.update(admission.id, {
        expectedCheckoutDate: v.expectedCheckoutDate || null,
        checkoutConfirmed: !!v.expectedCheckoutDate && !!v.checkoutConfirmed,
        monthlyRent: String(v.monthlyRent).trim(),
        notes: v.notes?.trim() || null,
      });
      notify('Stay details updated.');
      onDone();
    } catch (e) {
      if (applyServerErrors(e, setError)) setFormError('Please correct the highlighted fields.');
      else setFormError(errorMessage(e));
    }
  };

  return (
    <Modal show={!!admission} title="Edit stay details" onClose={onClose}
      footer={<>
        <button type="button" className="btn btn-light" onClick={onClose} disabled={isSubmitting}>Cancel</button>
        <button type="submit" form="admission-edit-form" className="btn btn-primary" disabled={isSubmitting}>
          {isSubmitting && <span className="spinner-border spinner-border-sm me-2" />}Save
        </button>
      </>}>
      <form id="admission-edit-form" onSubmit={handleSubmit(submit)} noValidate>
        {formError && <div className="alert alert-danger py-2">{formError}</div>}
        <FormField label="Expected checkout date" name="expectedCheckoutDate" type="date" min={admission ? addDays(1, admission.admissionDate) : undefined}
          register={register} errors={errors} help="Leave empty if the stay is open-ended." />
        <div className="form-check mb-3">
          <input className="form-check-input" type="checkbox" id="ea-confirmed" {...register('checkoutConfirmed')} />
          <label className="form-check-label" htmlFor="ea-confirmed">Checkout date confirmed by the resident</label>
          <div className="form-text">Unconfirmed dates are shown as "estimated" in the vacancy forecast.</div>
        </div>
        <FormField label="Monthly rent (₹)" name="monthlyRent" inputMode="decimal" register={register} errors={errors}
          rules={{ required: 'Enter the monthly rent', ...MONEY_RULE }} help="Applies to rent invoices generated from now on." />
        <FormField label="Notes" name="notes" as="textarea" register={register} errors={errors}
          rules={{ maxLength: { value: 1000, message: 'Max 1000 characters' } }} />
      </form>
    </Modal>
  );
}

/**
 * Move an admitted resident to another free bed (any accessible hostel).
 *
 * The stay can be handed over whole as `admission`, or named by `admissionId` alone - a room's bed and
 * a row in the resident list each know that much, but not the rent or the bed the stay started from,
 * which this dialog needs to show and to bound the transfer date. In that case it reads the stay
 * itself rather than make every caller fetch it.
 */
export function TransferModal({ admission: given, admissionId, onClose, onDone }) {
  const { notify } = useToast();
  const [fetched, setFetched] = useState(null);
  const admission = given || fetched;
  const [loadError, setLoadError] = useState(null);
  const [hostelId, setHostelId] = useState(null);
  const [pick, setPick] = useState(null);
  const [transferDate, setTransferDate] = useState(today());
  const [newMonthlyRent, setRent] = useState('');
  const [reason, setReason] = useState('');
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState(null);

  useEffect(() => {
    if (admission) {
      setHostelId(admission.hostelId); setPick(null); setTransferDate(today()); setRent(''); setReason(''); setErr(null);
    }
  }, [admission]);

  // Called with an id alone: read the stay, so the dialog can show where the resident is now.
  useEffect(() => {
    let alive = true;
    setLoadError(null);
    if (!given && admissionId) {
      admissionApi.get(admissionId)
        .then((a) => { if (alive) setFetched(a); })
        .catch((e) => { if (alive) setLoadError(errorMessage(e, 'Could not load this stay.')); });
    } else if (!admissionId) {
      setFetched(null);
    }
    return () => { alive = false; };
  }, [given, admissionId]);

  // A different sharing type charges a different rent, so the new bed's price is filled in rather than
  // left as the old one. It stays editable: the room's price is the default, not the verdict.
  const choose = (p) => {
    setPick(p);
    setRent(p.bed.rent != null ? String(p.bed.rent) : '');
  };

  const submit = async () => {
    if (!pick) { setErr('Choose the new bed.'); return; }
    if (newMonthlyRent && !/^\d+(\.\d{1,2})?$/.test(newMonthlyRent.trim())) { setErr('Enter a valid rent amount.'); return; }
    setBusy(true); setErr(null);
    try {
      await admissionApi.transfer(admission.id, {
        newBedId: pick.bed.id, transferDate, newMonthlyRent: newMonthlyRent.trim() || null, reason: reason.trim() || null,
      });
      notify(`Moved to room ${pick.room.roomNumber}, bed ${pick.bed.label}.`);
      onDone();
    } catch (e) {
      const fe = e?.response?.data?.fieldErrors;
      setErr(fe && Object.keys(fe).length ? Object.values(fe).join(' ') : errorMessage(e));
      if (e?.response?.status === 409) setPick(null);
    } finally { setBusy(false); }
  };

  const cur = admission?.currentBed;

  // What moving rooms does to the money, said plainly: a double at 12,000 and a single at 15,000 are
  // not the same stay, and the difference is easy to miss in a field that was already filled in.
  const oldRent = Number(admission?.monthlyRent);
  const picked = pick ? Number(pick.bed.rent) : null;
  const rentChanged = pick && Number.isFinite(picked) && Number.isFinite(oldRent) && picked !== oldRent;
  const rentNote = pick && (rentChanged
    ? `${pick.room.roomType || 'That room'} at ${money(picked)} — ${money(Math.abs(picked - oldRent))} ${picked > oldRent ? 'more' : 'less'} than now. Future rent invoices use this; ones already raised do not change.`
    : 'Same rent as now.');

  // The API moves the bed and the rent, never the deposit: say so rather than let a difference pass
  // unnoticed, since settling it is a payment or a refund, not a transfer.
  const oldDeposit = Number(admission?.securityDeposit);
  const newDeposit = pick ? Number(pick.room.securityDeposit) : null;
  const depositNote = pick && Number.isFinite(newDeposit) && Number.isFinite(oldDeposit) && newDeposit !== oldDeposit
    ? `This room's deposit is ${money(newDeposit)}; ${money(oldDeposit)} is held. The deposit is not changed by a transfer — collect or refund the difference from Payments.`
    : null;

  return (
    <Modal show={!!admission || !!admissionId} title="Transfer to another bed" onClose={onClose} size="xl"
      footer={<>
        <button type="button" className="btn btn-light" onClick={onClose} disabled={busy}>Cancel</button>
        <button type="button" className="btn btn-primary" onClick={submit} disabled={busy || !pick}>
          {busy && <span className="spinner-border spinner-border-sm me-2" />}Transfer{pick ? ` to ${pick.room.roomNumber}-${pick.bed.label}` : ''}
        </button>
      </>}>
      {loadError && <div className="alert alert-danger py-2" role="alert">{loadError}</div>}
      {!admission && !loadError && (
        <div className="text-center py-4 text-muted-hh"><span className="spinner-border spinner-border-sm me-2" />Loading the stay…</div>
      )}
      {err && <div className="alert alert-danger py-2" role="alert">{err}</div>}
      {admission && <>
      {cur && <p className="small text-muted-hh">Currently in <strong>{placeLine(cur.hostelName, cur.buildingName, `Room ${cur.roomNumber}`, `Bed ${cur.bedLabel}`)}</strong> since {date(cur.startDate)}.</p>}
      <div className="row g-3 mb-3">
        <div className="col-md-4">
          <label className="form-label" htmlFor="tr-hostel">Hostel</label>
          <HostelFilter id="tr-hostel" allowAll={false} value={hostelId} onChange={(id) => { setHostelId(id); setPick(null); }} />
        </div>
        <div className="col-6 col-md-4">
          <label className="form-label" htmlFor="tr-date">Transfer date</label>
          <input id="tr-date" type="date" className="form-control" value={transferDate} max={today()} min={cur?.startDate}
            onChange={(e) => setTransferDate(e.target.value)} />
        </div>
        <div className="col-6 col-md-4">
          <label className="form-label" htmlFor="tr-rent">New monthly rent (₹)</label>
          <input id="tr-rent" className="form-control" inputMode="decimal" value={newMonthlyRent} placeholder={`Keep ${money(admission?.monthlyRent)}`}
            onChange={(e) => setRent(e.target.value)} />
          {rentNote && (
            <div className="form-text">
              {rentNote}{' '}
              {rentChanged && (
                <button type="button" className="btn btn-link btn-sm p-0 align-baseline"
                  onClick={() => setRent(String(admission.monthlyRent ?? ''))}>
                  Keep {money(admission?.monthlyRent)}
                </button>
              )}
            </div>
          )}
        </div>
        {depositNote && (
          <div className="col-12">
            <div className="alert alert-warning py-2 mb-0 small" role="status">
              <Icon className="bi bi-info-circle me-1" aria-hidden="true" />{depositNote}
            </div>
          </div>
        )}
        <div className="col-12">
          <label className="form-label" htmlFor="tr-reason">Reason (optional)</label>
          <input id="tr-reason" className="form-control" maxLength={500} value={reason} onChange={(e) => setReason(e.target.value)} placeholder="e.g. Requested a single room" />
        </div>
      </div>
      <h6 className="fw-bold">Choose a free bed</h6>
      <BedPicker hostelId={hostelId} selectedBedId={pick?.bed.id} onSelect={choose} excludeBedId={cur?.bedId} />
      </>}
    </Modal>
  );
}
