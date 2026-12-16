import { useEffect, useMemo, useState } from 'react';
import { useForm } from 'react-hook-form';
import Modal from '../common/Modal';
import FormField, { applyServerErrors } from '../common/FormField';
import HostelFilter from '../common/HostelFilter';
import useApi from '../../hooks/useApi';
import { admissionApi, roomApi } from '../../services/endpoints';
import { errorMessage } from '../../services/apiClient';
import { useAuth } from '../../context/AuthContext';
import { useToast } from '../../context/ToastContext';
import { money, today } from '../../utils/format';

const MONEY_PATTERN = { value: /^\d+(\.\d{1,2})?$/, message: 'Enter an amount like 5000 or 5000.50' };
const CYCLES = [
  { value: 'MONTHLY', label: 'Monthly' }, { value: 'QUARTERLY', label: 'Quarterly' },
  { value: 'HALF_YEARLY', label: 'Half-yearly' }, { value: 'YEARLY', label: 'Yearly' }, { value: 'CUSTOM', label: 'Custom' },
];
const METHODS = [
  { value: 'CASH', label: 'Cash' }, { value: 'UPI', label: 'UPI' }, { value: 'BANK_TRANSFER', label: 'Bank transfer' },
  { value: 'CARD', label: 'Card' }, { value: 'OTHER', label: 'Other' },
];

const unique = (rooms, idKey, labelOf) => [...new Map(rooms.map((r) => [r[idKey], { id: r[idKey], label: labelOf(r) }])).values()];

function Select({ id, label, value, onChange, options, placeholder, disabled }) {
  return (
    <div className="col-12 col-sm-6 col-lg-4">
      <label className="form-label" htmlFor={id}>{label}<span className="text-danger ms-1" aria-hidden="true">*</span></label>
      <select id={id} className="form-select" value={value || ''} disabled={disabled}
        onChange={(e) => onChange(e.target.value ? Number(e.target.value) : null)}>
        <option value="">{placeholder}</option>
        {options.map((o) => <option key={o.id} value={o.id}>{o.label}</option>)}
      </select>
    </div>
  );
}

// Free beds plus reserved ones, so a guest who booked ahead can be admitted into their bed
const takeable = (b) => b.state === 'AVAILABLE' || (b.state === 'RESERVED' && !!b.reservation);

async function roomsWithBeds(hostelId) {
  const all = [];
  for (let page = 0; ; page += 1) {
    const res = await roomApi.list({ hostelId, page, size: 200 });
    all.push(...res.content);
    if (page + 1 >= (res.totalPages || 1)) break;
  }
  return all.filter((r) => r.beds.some(takeable));
}

/** Admit a registered (or returning) resident into a free bed. Mounted only while open. */
export default function AdmitModal({ resident, onClose, onDone }) {
  const { can } = useAuth();
  const { notify } = useToast();
  const [hostelId, setHostelId] = useState(resident.hostelId || null);
  const [buildingId, setBuildingId] = useState(null);
  const [floorId, setFloorId] = useState(null);
  const [roomId, setRoomId] = useState(null);
  const [bedId, setBedId] = useState(null);
  const [formError, setFormError] = useState(null);
  const { register, handleSubmit, setValue, setError, watch, formState: { errors, isSubmitting } } = useForm({
    defaultValues: {
      admissionDate: today(), monthlyRent: '', securityDeposit: '', billingCycle: 'MONTHLY', cycleMonths: '1',
      advanceAmount: '', advanceMethod: 'CASH', advanceReference: '', sendWhatsApp: !!resident.whatsappOptIn,
    },
  });
  const { data, loading, error, reload } = useApi(
    () => (hostelId ? roomsWithBeds(hostelId) : Promise.resolve(null)),
    [hostelId],
  );

  const rooms = useMemo(() => data || [], [data]);
  const inBuilding = rooms.filter((r) => r.buildingId === buildingId);
  const onFloor = inBuilding.filter((r) => r.floorId === floorId);
  const room = onFloor.find((r) => r.id === roomId);
  const freeBeds = (room?.beds || []).filter(takeable);
  const bed = freeBeds.find((b) => b.id === bedId);

  // Rent and deposit start from the chosen bed; staff can still change them
  useEffect(() => {
    if (!bed || !room) return;
    setValue('monthlyRent', String(bed.rent ?? room.monthlyRentPerBed ?? ''));
    setValue('securityDeposit', String(room.securityDeposit ?? ''));
  }, [bed?.id]); // eslint-disable-line react-hooks/exhaustive-deps

  const changeHostel = (v) => { setHostelId(v); setBuildingId(null); setFloorId(null); setRoomId(null); setBedId(null); };
  const changeBuilding = (v) => { setBuildingId(v); setFloorId(null); setRoomId(null); setBedId(null); };
  const changeFloor = (v) => { setFloorId(v); setRoomId(null); setBedId(null); };
  const changeRoom = (v) => { setRoomId(v); setBedId(null); };

  const submit = async (v) => {
    setFormError(null);
    if (!bed) { setFormError('Choose a hostel, building, floor, room and bed.'); return; }
    const advance = String(v.advanceAmount || '').trim();
    try {
      await admissionApi.admit({
        residentId: resident.id,
        bedId: bed.id,
        bookingId: bed.reservation?.bookingId ?? null,
        admissionDate: v.admissionDate,
        monthlyRent: String(v.monthlyRent).trim(),
        securityDeposit: String(v.securityDeposit).trim(),
        billingCycle: v.billingCycle,
        cycleMonths: v.billingCycle === 'CUSTOM' ? Number(v.cycleMonths) : null,
        advancePayment: Number(advance) > 0
          ? { amount: advance, method: v.advanceMethod, transactionReference: v.advanceReference.trim() || null }
          : null,
        sendWhatsApp: !!v.sendWhatsApp,
      });
      notify(`${resident.fullName} admitted to room ${room.roomNumber}, bed ${bed.label}.`);
      onDone();
    } catch (e) {
      applyServerErrors(e, setError);
      const fields = e?.response?.data?.fieldErrors;
      setFormError(fields && Object.keys(fields).length
        ? Object.entries(fields).map(([k, m]) => `${k}: ${m}`).join(' · ')
        : errorMessage(e));
      if (e?.response?.status === 409) { setBedId(null); reload(); }
    }
  };

  const cycle = watch('billingCycle');

  return (
    <Modal show title={`Admit ${resident.fullName}`} onClose={onClose} size="lg"
      footer={<>
        <button type="button" className="btn btn-light" onClick={onClose} disabled={isSubmitting}>Cancel</button>
        <button type="submit" form="admit-form" className="btn btn-primary" disabled={isSubmitting}>
          {isSubmitting && <span className="spinner-border spinner-border-sm me-2" />}Admit
        </button>
      </>}>
      <form id="admit-form" onSubmit={handleSubmit(submit)} noValidate>
        {formError && <div className="alert alert-danger py-2" role="alert">{formError}</div>}
        {error && <div className="alert alert-danger py-2" role="alert">{errorMessage(error)}</div>}
        <div className="row g-3 mb-3">
          <div className="col-12 col-sm-6 col-lg-4">
            <label className="form-label" htmlFor="admit-hostel">Hostel<span className="text-danger ms-1" aria-hidden="true">*</span></label>
            <HostelFilter id="admit-hostel" allowAll={false} value={hostelId} onChange={changeHostel} />
          </div>
          <Select id="admit-building" label="Building" value={buildingId} onChange={changeBuilding} placeholder="Select building…"
            options={unique(rooms, 'buildingId', (r) => r.buildingName)} />
          <Select id="admit-floor" label="Floor" value={floorId} onChange={changeFloor} placeholder="Select floor…" disabled={!buildingId}
            options={unique(inBuilding, 'floorId', (r) => r.floorName)} />
          <Select id="admit-room" label="Room" value={roomId} onChange={changeRoom} placeholder="Select room…" disabled={!floorId}
            options={onFloor.map((r) => ({ id: r.id, label: `${r.roomNumber} · ${money(r.monthlyRentPerBed)}` }))} />
          <Select id="admit-bed" label="Available bed" value={bedId} onChange={setBedId} placeholder="Select bed…" disabled={!roomId}
            options={freeBeds.map((b) => ({ id: b.id, label: b.reservation ? `Bed ${b.label} (reserved for ${b.reservation.guestName})` : `Bed ${b.label}` }))} />
        </div>
        {hostelId && !loading && data && rooms.length === 0 && (
          <div className="alert alert-warning py-2">There is no free bed in this hostel.</div>
        )}
        <div className="row g-3">
          <FormField className="col-12 col-sm-6 col-lg-4 mb-0" label="Admission date" name="admissionDate" type="date" max={today()}
            register={register} errors={errors}
            rules={{ required: 'Enter the admission date', validate: (v) => v <= today() || 'The date cannot be in the future' }} />
          <FormField className="col-6 col-lg-4 mb-0" label="Monthly rent (₹)" name="monthlyRent" inputMode="decimal"
            register={register} errors={errors} rules={{ required: 'Enter the monthly rent', pattern: MONEY_PATTERN }} />
          <FormField className="col-6 col-lg-4 mb-0" label="Security deposit (₹)" name="securityDeposit" inputMode="decimal"
            register={register} errors={errors} rules={{ required: 'Enter the deposit (0 if none)', pattern: MONEY_PATTERN }} />
          <FormField className="col-12 col-sm-6 col-lg-4 mb-0" label="Billing cycle" name="billingCycle" as="select" options={CYCLES}
            register={register} errors={errors} />
          {cycle === 'CUSTOM' && (
            <FormField className="col-12 col-sm-6 col-lg-4 mb-0" label="Months per bill" name="cycleMonths" type="number" min="1" max="12"
              register={register} errors={errors}
              rules={{ validate: (v) => (Number(v) >= 1 && Number(v) <= 12) || 'Between 1 and 12' }} />
          )}
        </div>
        {can('PAYMENT_COLLECT') && (
          <div className="row g-3 mt-0">
            <FormField className="col-12 col-sm-4 mb-0" label="Advance received (₹, optional)" name="advanceAmount" inputMode="decimal"
              register={register} errors={errors} rules={{ pattern: MONEY_PATTERN }} />
            <FormField className="col-6 col-sm-4 mb-0" label="Paid by" name="advanceMethod" as="select" options={METHODS}
              register={register} errors={errors} />
            <FormField className="col-6 col-sm-4 mb-0" label="Reference" name="advanceReference" register={register} errors={errors} />
          </div>
        )}
        <div className="form-check mt-3">
          <input className="form-check-input" type="checkbox" id="admit-whatsapp" disabled={!resident.whatsappOptIn} {...register('sendWhatsApp')} />
          <label className="form-check-label" htmlFor="admit-whatsapp">Send the admission confirmation on WhatsApp</label>
          {!resident.whatsappOptIn && <div className="form-text">Record the resident&apos;s WhatsApp consent first (Overview tab).</div>}
        </div>
      </form>
    </Modal>
  );
}
