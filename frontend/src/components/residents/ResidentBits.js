import { useEffect, useRef, useState } from 'react';
import AuthImage from '../common/AuthImage';

export const RESIDENT_STATUS = {
  ACTIVE: { label: 'Staying', cls: 'success', icon: 'bi-house-check' },
  REGISTERED: { label: 'Registered', cls: 'info', icon: 'bi-person-plus' },
  CHECKED_OUT: { label: 'Checked out', cls: 'secondary', icon: 'bi-box-arrow-right' },
  INACTIVE: { label: 'Inactive', cls: 'secondary', icon: 'bi-slash-circle' },
};

export const ADMISSION_STATUS = {
  ACTIVE: { label: 'Active', cls: 'success', icon: 'bi-house-check' },
  CHECKED_OUT: { label: 'Checked out', cls: 'secondary', icon: 'bi-box-arrow-right' },
  CANCELLED: { label: 'Cancelled', cls: 'secondary', icon: 'bi-x-circle' },
};

export const GENDERS = [
  { value: '', label: 'Not specified' },
  { value: 'MALE', label: 'Male' },
  { value: 'FEMALE', label: 'Female' },
  { value: 'OTHER', label: 'Other' },
];

export const ID_TYPES = [
  { value: '', label: 'Not provided' },
  { value: 'AADHAAR', label: 'Aadhaar card' },
  { value: 'PAN', label: 'PAN card' },
  { value: 'PASSPORT', label: 'Passport' },
  { value: 'DRIVING_LICENCE', label: 'Driving licence' },
  { value: 'VOTER_ID', label: 'Voter ID' },
  { value: 'COLLEGE_ID', label: 'College / employee ID' },
  { value: 'OTHER', label: 'Other' },
];

/**
 * What residents of a PG actually do, in the order a desk is likely to need them. The occupation is
 * stored as this plain text, not a code: it is a description shown back to people, and the list only
 * saves typing.
 */
export const OCCUPATIONS = [
  'Student',
  'Software engineer',
  'IT professional',
  'Private employee',
  'Government employee',
  'Business / self-employed',
  'Doctor / healthcare',
  'Teacher / lecturer',
  'Intern / trainee',
  'Job seeker',
];

const OTHER = '__other__';

/**
 * Occupation as a pick list that still takes anything: the handful of answers a desk sees all day are
 * one tap away, and "Other" opens a box for the rest. Whatever is stored stays plain text, so an
 * occupation typed before this list existed - or one no list would have guessed - loads back into the
 * box with its own words intact instead of being quietly dropped to blank.
 */
export function OccupationField({
  register, errors, watch, setValue, name = 'occupation', label = 'Occupation',
  rules = { maxLength: { value: 100, message: 'Max 100 characters' } },
}) {
  const value = watch(name) || '';
  const listed = OCCUPATIONS.includes(value);
  const [typing, setTyping] = useState(!!value && !listed);
  // An edit form fills its values after mount, so the switch to the box has to follow the value.
  useEffect(() => { if (value && !listed) setTyping(true); }, [value, listed]);

  const error = errors?.[name]?.message;
  const pick = typing ? OTHER : value;

  const choose = (e) => {
    const next = e.target.value;
    setTyping(next === OTHER);
    setValue(name, next === OTHER ? '' : next, { shouldDirty: true, shouldValidate: true });
  };

  return (
    <div className="mb-3">
      <label className="form-label" htmlFor={`f-${name}-pick`}>{label}</label>
      <select id={`f-${name}-pick`} className="form-select" value={pick} onChange={choose}>
        <option value="">Not specified</option>
        {OCCUPATIONS.map((o) => <option key={o} value={o}>{o}</option>)}
        <option value={OTHER}>Other…</option>
      </select>
      {typing && (
        // eslint-disable-next-line jsx-a11y/no-autofocus
        <input className={`form-control mt-2 ${error ? 'is-invalid' : ''}`} autoFocus
          aria-label={`${label}, typed in`} placeholder="e.g. Chartered accountant"
          {...register(name, rules)} />
      )}
      {error && <div className="invalid-feedback d-block">{error}</div>}
    </div>
  );
}

/**
 * Keeps the guardian in step with the emergency contact while they are the same person, which at a PG
 * desk they usually are. Returns the tick box's state and whether the guardian name and phone are
 * being mirrored: ticked, they follow every keystroke of the emergency contact and are not edited on
 * their own; unticked, the copied details stay where they are and become editable again, so turning
 * the box off is never a way to lose what was typed.
 *
 * The guardian's relation is deliberately left alone: "Father" is still worth recording about the one
 * person both fields name.
 */
export function useSameAsEmergency(watch, setValue) {
  const [name, phone, guardianName, guardianPhone] = watch([
    'emergencyContactName', 'emergencyContactPhone', 'guardianName', 'guardianPhone',
  ]);
  const [same, setSame] = useState(false);
  const looked = useRef(false);

  // Ticking or unticking settles it for good: the values are only ever read to make the first guess.
  const choose = (next) => { looked.current = true; setSame(next); };

  // An edit form fills its values after mount: a resident saved with the two already identical opens
  // with the box ticked. Only on that first look, so unticking it is not undone a keystroke later.
  useEffect(() => {
    if (looked.current) return;
    if (!name && !phone && !guardianName && !guardianPhone) return;
    looked.current = true;
    setSame(!!(name || phone) && guardianName === name && guardianPhone === phone);
  }, [name, phone, guardianName, guardianPhone]);

  useEffect(() => {
    if (!same) return;
    const opts = { shouldDirty: true, shouldValidate: true };
    if (guardianName !== name) setValue('guardianName', name || '', opts);
    if (guardianPhone !== phone) setValue('guardianPhone', phone || '', opts);
  }, [same, name, phone, guardianName, guardianPhone, setValue]);

  return { same, setSame: choose };
}

/** The tick box itself, so both resident forms word it the same way. */
export function SameAsEmergencyCheck({ same, setSame, id = 'guardian-same' }) {
  return (
    <div className="form-check mb-3">
      <input className="form-check-input" type="checkbox" id={id} checked={same}
        onChange={(e) => setSame(e.target.checked)} />
      <label className="form-check-label" htmlFor={id}>
        Guardian is the same person as the emergency contact
      </label>
    </div>
  );
}

export const initials = (name) => String(name || '?').trim().split(/\s+/).slice(0, 2).map((p) => p[0]).join('').toUpperCase();

/** Round photo with initials fallback. */
export function ResidentAvatar({ name, photoUrl, size = 38 }) {
  const style = { width: size, height: size, fontSize: size * 0.38, flexShrink: 0, overflow: 'hidden' };
  const fallback = <span aria-hidden="true">{initials(name)}</span>;
  return (
    <span className="hh-avatar" style={style}>
      {photoUrl ? <AuthImage src={photoUrl} alt={name} fallback={fallback} /> : fallback}
    </span>
  );
}
