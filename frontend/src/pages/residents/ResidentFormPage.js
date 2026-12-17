import { EMAIL, OPT_PHONE, PHONE } from '@hostelhub/shared/validation';
import { useEffect, useState } from 'react';
import { Link, useLocation, useNavigate, useParams } from 'react-router-dom';
import { useForm } from 'react-hook-form';
import { LuBedDouble } from 'react-icons/lu';
import './ResidentForm.css';
import Modal from '../../components/common/Modal';
import FormField, { applyServerErrors } from '../../components/common/FormField';
import IdDocumentFiles from '../../components/residents/IdDocumentFiles';
import { ErrorState, LoadingState } from '../../components/common/States';
import {
  GENDERS, ID_TYPES, OccupationField, SameAsEmergencyCheck, useSameAsEmergency,
} from '../../components/residents/ResidentBits';
import { useAuth } from '../../context/AuthContext';
import { useHostels } from '../../context/HostelContext';
import { useToast } from '../../context/ToastContext';
import VacancyPicker from '../../components/residents/VacancyPicker';
import { admissionApi, residentApi } from '../../services/endpoints';
import { errorMessage } from '../../services/apiClient';
import { today } from '../../utils/format';
import Icon from '../../components/common/Icon';


const FIELDS = ['fullName', 'mobile', 'alternateMobile', 'email', 'dateOfBirth', 'gender', 'address', 'emergencyContactName',
  'emergencyContactPhone', 'idDocumentType', 'idDocumentNumber', 'guardianName', 'guardianPhone', 'guardianRelation', 'occupation', 'notes'];

const emptyForm = (hostelId) => ({
  ...Object.fromEntries(FIELDS.map((f) => [f, ''])), hostelId: hostelId ? String(hostelId) : '', whatsappOptIn: false,
});

const fromProfile = (p) => ({
  ...Object.fromEntries(FIELDS.map((f) => [f, p[f] ?? ''])), hostelId: String(p.hostelId), whatsappOptIn: !!p.whatsappOptIn,
});

/** Converts form values to a ResidentRequest (blank optional fields become null). */
export const toResidentRequest = (v) => {
  const body = { hostelId: Number(v.hostelId), whatsappOptIn: !!v.whatsappOptIn };
  FIELDS.forEach((f) => {
    const val = typeof v[f] === 'string' ? v[f].trim() : v[f];
    body[f] = val === '' || val === undefined ? null : val;
  });
  return body;
};

function Section({ title, icon, children, className = '', bodyClass = 'row g-0 gx-2 gx-md-3', search, action }) {
  return (
    <section className={`rf-section ${className}`}>
      <div className="rf-head">
        <h2 className="rf-title"><span className="rf-icon" aria-hidden="true">{icon}</span>{title}</h2>
        {search && <div className="rf-search">{search}</div>}
        {action && <div className="rf-action">{action}</div>}
      </div>
      <div className={`rf-body ${bodyClass}`}>{children}</div>
    </section>
  );
}

export default function ResidentFormPage() {
  const { id } = useParams();
  const isEdit = !!id;
  const navigate = useNavigate();
  const location = useLocation();
  // Back to where the dialog was opened from; a pasted link has nowhere to go back to.
  const close = () => {
    if (location.key !== 'default') navigate(-1);
    else navigate(isEdit ? `/residents/${id}` : '/residents');
  };
  const showTop = () => document.getElementById('resident-form')?.scrollIntoView?.();
  const { can } = useAuth();
  const { hostels, selectedHostelId } = useHostels();
  const { notify } = useToast();
  const [loading, setLoading] = useState(isEdit);
  const [loadError, setLoadError] = useState(null);
  const [profile, setProfile] = useState(null);
  const [formError, setFormError] = useState(null);
  const [created, setCreated] = useState(null);
  const [bed, setBed] = useState(null);
  const [rent, setRent] = useState('');
  const [deposit, setDeposit] = useState('');
  // An ID scan chosen before the resident exists; uploaded the moment they do.
  const [pendingDoc, setPendingDoc] = useState(null);
  const { register, handleSubmit, reset, setError, setValue, getValues, watch, formState: { errors, isSubmitting } } = useForm({
    defaultValues: emptyForm(selectedHostelId),
  });
  const { same: sameGuardian, setSame: setSameGuardian } = useSameAsEmergency(watch, setValue);

  useEffect(() => { document.title = `${isEdit ? 'Edit resident' : 'Add resident'} · HostelHub`; }, [isEdit]);

  const assigning = !isEdit && can('RESIDENT_MANAGE');
  const hostelId = Number(watch('hostelId')) || null;
  // A bed belongs to one hostel: changing hostel drops the choice.
  useEffect(() => { setBed(null); setBedSearch(''); }, [hostelId]);
  const [bedSearch, setBedSearch] = useState('');

  const chooseBed = (choice) => {
    setBed(choice);
    setRent(choice && choice.rent > 0 ? String(choice.rent) : '');
    setDeposit(choice ? String(choice.room.deposit) : '');
  };

  const load = async () => {
    setLoading(true); setLoadError(null);
    try {
      const p = await residentApi.get(id);
      setProfile(p);
      reset(fromProfile(p));
    } catch (e) { setLoadError(e); } finally { setLoading(false); }
  };
  useEffect(() => { if (isEdit) load(); }, [id]); // eslint-disable-line react-hooks/exhaustive-deps

  // After an upload, only the document list is re-read: a full `load()` would reset the form and take
  // with it everything typed but not yet saved.
  const refreshDocs = async () => {
    try { setProfile(await residentApi.get(id)); } catch { /* the upload itself already reported */ }
  };

  // Default the hostel once the list is available (create mode).
  useEffect(() => {
    if (!isEdit && !getValues('hostelId') && hostels.length > 0) setValue('hostelId', String(selectedHostelId || hostels[0].id));
  }, [hostels, selectedHostelId, isEdit, getValues, setValue]);

  const submit = async (v) => {
    setFormError(null);
    const money = /^\d+(\.\d{1,2})?$/;
    if (assigning && bed && !(money.test(rent.trim()) && Number(rent) > 0 && money.test(deposit.trim()))) {
      setFormError('Enter the monthly rent and the deposit (0 if none) for the chosen bed.');
      showTop();
      return;
    }
    try {
      const body = toResidentRequest(v);
      // A disabled select is not submitted: keep the current hostel for admitted residents.
      if (admitted) body.hostelId = profile.hostelId;
      if (isEdit) {
        await residentApi.update(id, body);
        notify('Resident details saved.');
        navigate(`/residents/${id}`);
      } else {
        const res = await residentApi.create(body);
        notify(`${res.fullName || body.fullName} added.`);
        // The resident is saved either way: a scan that fails to upload is said so plainly and can be
        // added from the profile, rather than failing the whole registration.
        if (pendingDoc) {
          try {
            await residentApi.uploadDocument(res.id, pendingDoc, 'ID_PROOF');
          } catch (ex) {
            notify(`${errorMessage(ex)} The ID scan was not uploaded; add it from the profile.`, 'danger');
          }
          setPendingDoc(null);
        }
        if (assigning && bed) {
          try {
            await admissionApi.admit({
              residentId: res.id, bedId: bed.id, admissionDate: today(), monthlyRent: rent.trim(),
              securityDeposit: deposit.trim(), billingCycle: 'MONTHLY', sendWhatsApp: body.whatsappOptIn,
            });
            notify(`Assigned to ${bed.room.title}, bed ${bed.label}.`);
            navigate(`/residents/${res.id}?tab=stay`);
            return;
          } catch (e) {
            // The resident is saved; only the bed was not assigned.
            notify(`Added, but the bed could not be assigned: ${errorMessage(e)}`, 'danger');
            navigate(`/residents/${res.id}?tab=stay&admit=1`);
            return;
          }
        }
        setCreated(res);
        showTop();
      }
    } catch (e) {
      if (applyServerErrors(e, setError)) setFormError('Please correct the highlighted fields.');
      else setFormError(errorMessage(e));
      showTop();
    }
  };

  const admitted = isEdit && profile?.status === 'ACTIVE';
  // Keep values stored by older records selectable even if they are not in the standard lists.
  const withCurrent = (opts, value) => (value && !opts.some((o) => o.value === value) ? [...opts, { value, label: value }] : opts);

  const title = isEdit ? `Edit ${profile?.fullName || 'resident'}` : 'Add resident';
  const dialog = (children, footer, heading = title) => (
    <Modal show persistent size="xl" className="rf-dialog" title={heading} onClose={close} footer={footer}>{children}</Modal>
  );

  if (loading) return dialog(<LoadingState label="Loading resident…" />);
  if (loadError) return dialog(<ErrorState error={loadError} onRetry={load} />);

  if (created) {
    return dialog(
      <div className="text-center py-4">
        <Icon className="bi bi-check-circle-fill text-success fs-1" aria-hidden="true" />
        <h2 className="h5 fw-bold mt-2">{created.fullName} is registered</h2>
        <p className="text-muted-hh">They are not in a bed yet. Admit them now, or open the profile to upload documents first.</p>
        <div className="d-flex flex-column flex-sm-row justify-content-center gap-2">
          {can('RESIDENT_MANAGE') && <Link to={`/residents/${created.id}?tab=stay&admit=1`} className="btn btn-primary"><Icon className="bi bi-door-open me-1" />Admit now</Link>}
          <Link to={`/residents/${created.id}`} className="btn btn-light"><Icon className="bi bi-person-vcard me-1" />Go to profile</Link>
          <button type="button" className="btn btn-light" onClick={() => { setCreated(null); reset(emptyForm(getValues('hostelId'))); }}>
            <Icon className="bi bi-plus-lg me-1" />Add another</button>
        </div>
      </div>,
      null, 'Resident added',
    );
  }

  const hostelOptions = [{ value: '', label: 'Select hostel…' }, ...hostels.map((h) => ({ value: String(h.id), label: h.name }))];

  return dialog(
      <form id="resident-form" onSubmit={handleSubmit(submit)} noValidate>
        {formError && <div className="alert alert-danger" role="alert">{formError}</div>}

        <Section title="Personal & Contact Details" icon={<Icon className="bi bi-person" />}>
          <div className="col-12"><FormField label="Full name" name="fullName" register={register} errors={errors} autoComplete="name" placeholder="Enter full name"
            rules={{ required: 'Enter the full name', maxLength: { value: 150, message: 'Max 150 characters' } }} /></div>


          <div className="col-6 col-md-4"><FormField label="Date of birth" name="dateOfBirth" type="date" max={today()} register={register} errors={errors} /></div>
          <div className="col-6 col-md-4"><FormField label="Gender" name="gender" as="select" options={withCurrent(GENDERS, profile?.gender)} register={register} errors={errors} /></div>
          <div className="col-md-4"><OccupationField register={register} errors={errors} watch={watch} setValue={setValue} /></div>

          <div className="col-md-4"><FormField label="Mobile" name="mobile" type="tel" inputMode="tel" autoComplete="tel" register={register} errors={errors} placeholder="Enter mobile number"
            rules={{ required: 'Enter the mobile number', pattern: PHONE }} /></div>
          <div className="col-md-4"><FormField label="Alternate mobile" name="alternateMobile" type="tel" inputMode="tel" register={register} errors={errors} placeholder="Enter alternate number"
            rules={{ pattern: OPT_PHONE }} /></div>
          <div className="col-md-4"><FormField label="Email" name="email" type="email" autoComplete="email" register={register} errors={errors} placeholder="Enter email address"
            rules={{ pattern: EMAIL }} /></div>

          <div className="col-12"><FormField label="Permanent address" name="address" as="textarea" rows={2} register={register} errors={errors} placeholder="Enter permanent address"
            rules={{ maxLength: { value: 500, message: 'Max 500 characters' } }} /></div>

          <div className="col-md-6"><FormField label="Document type" name="idDocumentType" as="select" options={withCurrent(ID_TYPES, profile?.idDocumentType)} register={register} errors={errors} /></div>
          <div className="col-md-6"><FormField label="Document number" name="idDocumentNumber" register={register} errors={errors} placeholder="Enter document number"
            rules={{ maxLength: { value: 60, message: 'Max 60 characters' } }} /></div>
          <IdDocumentFiles residentId={isEdit ? id : null} documents={profile?.documents} onUploaded={refreshDocs}
            pendingFile={pendingDoc} setPendingFile={setPendingDoc} canManage={can('RESIDENT_MANAGE')} />
        </Section>

        <Section title="Emergency contact & guardian" icon={<Icon className="bi bi-shield-check" />} bodyClass="rf-five">
          <FormField label="Emergency contact name" name="emergencyContactName" register={register} errors={errors} placeholder="Enter name" />
          <FormField label="Emergency contact phone" name="emergencyContactPhone" type="tel" inputMode="tel" register={register} errors={errors} placeholder="Enter phone number"
            rules={{ pattern: OPT_PHONE }} />
          <FormField label="Guardian name" name="guardianName" register={register} errors={errors} placeholder="Enter guardian name"
            disabled={sameGuardian} />
          <FormField label="Guardian phone" name="guardianPhone" type="tel" inputMode="tel" register={register} errors={errors} placeholder="Enter phone number"
            disabled={sameGuardian} rules={{ pattern: OPT_PHONE }} />
          <FormField label="Relation" name="guardianRelation" register={register} errors={errors} placeholder="Father, Mother…" />
          <div style={{ gridColumn: '1 / -1' }}><SameAsEmergencyCheck same={sameGuardian} setSame={setSameGuardian} /></div>
        </Section>

        <Section title="WhatsApp & Notes" icon={<Icon className="bi bi-whatsapp" />} className="rf-whatsapp">
          <div className="col-md-6">
            <div className="form-check">
              <input className="form-check-input" type="checkbox" id="f-whatsappOptIn" {...register('whatsappOptIn')} />
              <label className="form-check-label" htmlFor="f-whatsappOptIn">The resident agrees to receive WhatsApp messages from the hostel.</label>
            </div>
            <div className="form-text mb-2">Tick only with their consent. They can opt out at any time.</div>
          </div>
          <div className="col-md-6"><FormField label="Notes" name="notes" as="textarea" rows={1} register={register} errors={errors} placeholder="Add any additional notes…"
            rules={{ maxLength: { value: 1000, message: 'Max 1000 characters' } }} /></div>
        </Section>

        {/* The hostel is chosen here, next to its beds. Editing has no bed to pick, only the hostel. */}
        <Section title={assigning ? 'Available Bed Details' : 'Hostel'} icon={<LuBedDouble />} className="rf-beds" bodyClass=""
          search={assigning && (
            <input type="search" className="form-control form-control-sm" aria-label="Search vacant beds"
              placeholder="Search room, floor or type" value={bedSearch} onChange={(e) => setBedSearch(e.target.value)}
              // Enter here must not save the resident.
              onKeyDown={(e) => { if (e.key === 'Enter') e.preventDefault(); }} />
          )}
          action={<FormField label="Hostel" name="hostelId" as="select" options={hostelOptions} register={register} errors={errors}
            disabled={admitted} help={admitted ? 'Use a bed transfer to move an admitted resident.' : undefined}
            rules={{ required: 'Select a hostel' }} />}>
          {assigning && (
            <>
            <VacancyPicker hostelId={hostelId} value={bed?.id ?? null} onChoose={chooseBed} search={bedSearch} />
            {bed ? (
              <div className="row g-2 mt-1">
                <div className="col-12"><strong>{bed.room.title}, bed {bed.label}</strong></div>
                <div className="col-6 col-md-3">
                  <label className="form-label" htmlFor="new-rent">Monthly rent (₹)</label>
                  <input id="new-rent" className="form-control" inputMode="decimal" value={rent} onChange={(e) => setRent(e.target.value)} />
                </div>
                <div className="col-6 col-md-3">
                  <label className="form-label" htmlFor="new-deposit">Security deposit (₹)</label>
                  <input id="new-deposit" className="form-control" inputMode="decimal" value={deposit} onChange={(e) => setDeposit(e.target.value)} />
                </div>
              </div>
            ) : <div className="form-text">Optional: leave unselected to assign a bed later.</div>}
            </>
          )}
        </Section>
      </form>,
    <>
      <button type="button" className="btn btn-light" onClick={close}>Cancel</button>
      <button type="submit" form="resident-form" className="btn btn-primary" disabled={isSubmitting}>
        {isSubmitting && <span className="spinner-border spinner-border-sm me-2" />}{isEdit ? 'Save changes' : 'Add resident'}
      </button>
    </>,
  );
}
