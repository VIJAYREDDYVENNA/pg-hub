import { useCallback, useEffect, useRef, useState } from 'react';
import { useForm } from 'react-hook-form';
import Modal from '../common/Modal';
import FormField, { applyServerErrors } from '../common/FormField';
import MapPicker from '../common/MapPicker';
import HostelImagesField, { MAX_HOSTEL_IMAGES } from './HostelImagesField';
import { hostelApi, userApi } from '../../services/endpoints';
import { errorMessage } from '../../services/apiClient';
import { lookupPincode, isValidPincode } from '../../services/pincode';
import { useAuth } from '../../context/AuthContext';
import { useToast } from '../../context/ToastContext';

export const HOSTEL_TYPES = [
  { value: 'BOYS', label: 'Boys' },
  { value: 'GIRLS', label: 'Girls' },
  { value: 'CO_LIVING', label: 'Co-living' },
  { value: 'OTHER', label: 'Other' },
];

const EMPTY = {
  name: '', hostelType: 'BOYS', address: '', city: '', state: '', pinCode: '',
  contactNumber: '', email: '', managerUserId: '', status: 'ACTIVE',
};

const toForm = (h) => (h ? {
  name: h.name || '', hostelType: h.hostelType || 'BOYS', address: h.address || '', city: h.city || '',
  state: h.state || '', pinCode: h.pinCode || '', contactNumber: h.contactNumber || '', email: h.email || '',
  managerUserId: h.managerUserId ? String(h.managerUserId) : '', status: h.status || 'ACTIVE',
} : EMPTY);

const blank = (v) => (v === undefined || v === null || String(v).trim() === '' ? null : String(v).trim());

/** The owner portal talks to its own endpoints; the super admin passes an adminApi-backed equivalent. */
const OWNER_API = {
  create: (body) => hostelApi.create(body),
  update: (id, body) => hostelApi.update(id, body),
  addImage: (id, file) => hostelApi.addImage(id, file),
  removeImage: (id, imageId) => hostelApi.removeImage(id, imageId),
};

/**
 * Create / edit a hostel (hostel = null for create). Calls onSaved(savedHostel).
 *
 * @param api         override the endpoints used, so the super admin can save on an owner's behalf
 * @param managers    pre-loaded manager options; when omitted the signed-in user's staff list is fetched
 * @param canPickManager  override the permission check (the super admin may always assign a manager)
 */
export default function HostelFormModal({
  show, hostel, onClose, onSaved, api = OWNER_API, managers: managersProp, canPickManager: canPickOverride,
}) {
  const { can } = useAuth();
  const { notify } = useToast();
  const [managers, setManagers] = useState([]);
  const [coords, setCoords] = useState({ latitude: null, longitude: null });
  const [pending, setPending] = useState([]);
  const [removedIds, setRemovedIds] = useState([]);
  const [pinLookup, setPinLookup] = useState(null);
  const [formError, setFormError] = useState(null);
  const {
    register, handleSubmit, reset, setError, setValue, getValues, watch,
    formState: { errors, isSubmitting },
  } = useForm({ defaultValues: EMPTY });

  const canPickManager = canPickOverride ?? can('STAFF_MANAGE');
  const usesOwnManagerList = managersProp === undefined;
  const savedImages = hostel?.images || [];

  // Remembers what we filled in from a PIN code or map result, so a later lookup may replace its own
  // guess but never something the user typed by hand.
  const autoFilled = useRef({ city: '', state: '', pinCode: '' });

  useEffect(() => {
    if (!show) return;
    reset(toForm(hostel));
    setCoords({ latitude: hostel?.latitude ?? null, longitude: hostel?.longitude ?? null });
    setPending([]);
    setRemovedIds([]);
    setPinLookup(null);
    setFormError(null);
    autoFilled.current = { city: '', state: '', pinCode: '' };
  }, [show, hostel, reset]);

  useEffect(() => {
    if (!show || !usesOwnManagerList || !canPickManager) return undefined;
    let alive = true;
    userApi.list()
      .then((list) => { if (alive) setManagers((Array.isArray(list) ? list : list?.content || []).filter((u) => u.enabled !== false)); })
      .catch(() => { if (alive) setManagers([]); });
    return () => { alive = false; };
  }, [show, usesOwnManagerList, canPickManager]);

  /** Writes a looked-up value only over an empty box or one we filled in ourselves. */
  const fillIfUntouched = useCallback((field, value) => {
    if (!value) return;
    const current = String(getValues(field) || '').trim();
    if (current && current !== autoFilled.current[field]) return;
    setValue(field, value, { shouldValidate: true });
    autoFilled.current[field] = value;
  }, [getValues, setValue]);

  // --- PIN code -> city / state ------------------------------------------
  const pinCode = watch('pinCode');
  useEffect(() => {
    if (!show || !isValidPincode(pinCode)) { setPinLookup(null); return undefined; }
    let alive = true;
    setPinLookup('loading');
    // Debounced: the field is watched on every keystroke and the sixth digit should settle first.
    const timer = setTimeout(() => {
      lookupPincode(pinCode).then((res) => {
        if (!alive) return;
        if (!res) { setPinLookup('unknown'); return; }
        fillIfUntouched('city', res.city);
        fillIfUntouched('state', res.state);
        setPinLookup(`${res.city}, ${res.state}`);
      });
    }, 400);
    return () => { alive = false; clearTimeout(timer); };
  }, [pinCode, show, fillIfUntouched]);

  // --- map -> coordinates (and address, when it came from a search result)
  const onMapChange = useCallback(({ latitude, longitude, address }) => {
    setCoords({ latitude, longitude });
    if (address) {
      fillIfUntouched('city', address.city);
      fillIfUntouched('state', address.state);
      fillIfUntouched('pinCode', address.pinCode);
    }
  }, [fillIfUntouched]);

  const addPending = (files) => setPending((p) => [...p, ...files]);
  const removePending = (i) => setPending((p) => p.filter((_, idx) => idx !== i));
  const removeSaved = (id) => setRemovedIds((r) => [...r, id]);

  const submit = async (v) => {
    setFormError(null);
    // The map always sets both coordinates together, but they can also be typed in by hand when Google
    // Maps is unavailable. Checked here because they are not form fields, so a server-side rejection of
    // them would have nothing to highlight.
    const { latitude, longitude } = coords;
    if ((latitude === null) !== (longitude === null)) {
      setFormError('Enter both latitude and longitude, or leave both blank.');
      return;
    }
    if (latitude !== null && (Math.abs(latitude) > 90 || Math.abs(longitude) > 180)) {
      setFormError('Latitude must be between -90 and 90, and longitude between -180 and 180.');
      return;
    }
    const body = {
      name: v.name.trim(), hostelType: v.hostelType, address: v.address.trim(), city: v.city.trim(),
      state: v.state.trim(), pinCode: v.pinCode.trim(),
      latitude: coords.latitude, longitude: coords.longitude,
      contactNumber: blank(v.contactNumber), email: blank(v.email),
      managerUserId: v.managerUserId ? Number(v.managerUserId) : (hostel?.managerUserId && !canPickManager ? hostel.managerUserId : null),
      status: v.status,
    };
    try {
      let saved = hostel ? await api.update(hostel.id, body) : await api.create(body);
      // Photos are a second round of calls; the hostel itself is already safe at this point, so a failed
      // upload warns rather than losing the user's work.
      try {
        for (const id of removedIds) {
          saved = await api.removeImage(saved.id, id);
        }
        for (const file of pending) {
          saved = await api.addImage(saved.id, file);
        }
      } catch (e) {
        notify(`Hostel saved, but the photos were not fully updated: ${errorMessage(e)}`, 'warning');
      }
      notify(hostel ? 'Hostel updated.' : `Hostel "${saved.name}" created.`);
      onSaved?.(saved);
    } catch (e) {
      if (!applyServerErrors(e, setError)) setFormError(errorMessage(e));
      else setFormError('Please correct the highlighted fields.');
    }
  };

  const managerList = managersProp ?? managers;
  const managerOptions = [{ value: '', label: 'No manager assigned' },
    ...managerList.map((u) => ({ value: String(u.id), label: `${u.fullName}${u.email ? ` (${u.email})` : ''}` }))];
  if (hostel?.managerUserId && !managerList.some((u) => u.id === hostel.managerUserId)) {
    managerOptions.push({ value: String(hostel.managerUserId), label: hostel.managerName || `User #${hostel.managerUserId}` });
  }

  const pinHelp = pinLookup === 'loading' ? 'Looking up the city…'
    : pinLookup === 'unknown' ? 'PIN code not recognised — enter the city and state yourself.'
      : pinLookup ? `Matched ${pinLookup}.` : '6 digits. City and state fill in automatically.';

  return (
    <Modal show={show} title={hostel ? `Edit ${hostel.name}` : 'Add hostel'} onClose={onClose} size="lg"
      footer={<>
        <button type="button" className="btn btn-light" onClick={onClose} disabled={isSubmitting}>Cancel</button>
        <button type="submit" form="hostel-form" className="btn btn-primary" disabled={isSubmitting}>
          {isSubmitting && <span className="spinner-border spinner-border-sm me-2" />}{hostel ? 'Save changes' : 'Create hostel'}
        </button>
      </>}>
      <form id="hostel-form" onSubmit={handleSubmit(submit)} noValidate>
        {formError && <div className="alert alert-danger py-2" role="alert">{formError}</div>}
        <div className="row g-0 gx-md-3">
          <div className="col-md-8"><FormField label="Hostel name" name="name" register={register} errors={errors}
            rules={{ required: 'Enter the hostel name', maxLength: { value: 150, message: 'Max 150 characters' } }} /></div>
          <div className="col-md-4"><FormField label="Type" name="hostelType" as="select" options={HOSTEL_TYPES} register={register} errors={errors} rules={{ required: 'Select a type' }} /></div>
          <div className="col-12"><FormField label="Address" name="address" register={register} errors={errors}
            rules={{ required: 'Enter the address', maxLength: { value: 255, message: 'Max 255 characters' } }} /></div>
          <div className="col-md-4"><FormField label="PIN code" name="pinCode" inputMode="numeric" register={register} errors={errors}
            help={pinHelp}
            rules={{ required: 'Enter the PIN code', pattern: { value: /^[0-9]{6}$/, message: 'PIN code must be 6 digits' } }} /></div>
          <div className="col-md-4"><FormField label="City" name="city" register={register} errors={errors} rules={{ required: 'Enter the city' }} /></div>
          <div className="col-md-4"><FormField label="State" name="state" register={register} errors={errors} rules={{ required: 'Enter the state' }} /></div>

          <div className="col-12 mb-3">
            <span className="form-label d-block">Location on the map</span>
            <MapPicker latitude={coords.latitude} longitude={coords.longitude} onChange={onMapChange} height={300} />
          </div>

          <div className="col-md-6"><FormField label="Contact number" name="contactNumber" type="tel" register={register} errors={errors}
            rules={{ pattern: { value: /^$|^[+0-9 ]{7,20}$/, message: 'Enter a valid phone number' } }} /></div>
          <div className="col-md-6"><FormField label="Email" name="email" type="email" register={register} errors={errors} /></div>
          {canPickManager && (
            <div className="col-md-6"><FormField label="Manager" name="managerUserId" as="select" options={managerOptions} register={register} errors={errors}
              help="Staff user responsible for this hostel (optional)." /></div>
          )}
          <div className="col-md-6"><FormField label="Status" name="status" as="select" register={register} errors={errors}
            options={[{ value: 'ACTIVE', label: 'Active' }, { value: 'INACTIVE', label: 'Inactive' }]} /></div>

          <div className="col-12">
            <HostelImagesField saved={savedImages} removedIds={removedIds} pending={pending}
              onAdd={addPending} onRemoveSaved={removeSaved} onRemovePending={removePending}
              disabled={isSubmitting} />
          </div>
        </div>
      </form>
    </Modal>
  );
}

export { MAX_HOSTEL_IMAGES };
