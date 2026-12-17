import { useRef, useState } from 'react';
import { useForm } from 'react-hook-form';
import useApi from '../../hooks/useApi';
import { residentPortalApi } from '../../services/endpoints';
import { AsyncContent } from '../../components/common/States';
import ResidentPageHeader from '../../components/resident/ResidentPageHeader';
import StatusBadge from '../../components/common/StatusBadge';
import Modal from '../../components/common/Modal';
import ConfirmDialog from '../../components/common/ConfirmDialog';
import FormField, { applyServerErrors } from '../../components/common/FormField';
import AuthImage from '../../components/common/AuthImage';
import Icon from '../../components/common/Icon';
import {
  GENDERS, OccupationField, SameAsEmergencyCheck, useSameAsEmergency,
} from '../../components/residents/ResidentBits';
import { useAuth } from '../../context/AuthContext';
import { useToast } from '../../context/ToastContext';
import { errorMessage } from '../../services/apiClient';
import { addDays, date, money } from '../../utils/format';
import downscaleImage from '../../utils/imageDownscale';

/** The resident's own details, and where they give notice that they are leaving. */
export default function ResidentStayPage() {
  const { user } = useAuth();
  const { notify } = useToast();
  const [giving, setGiving] = useState(false);
  const [withdrawing, setWithdrawing] = useState(null);

  const [editing, setEditing] = useState(false);
  const stay = useApi(() => residentPortalApi.me(), []);
  const profile = useApi(() => residentPortalApi.profile(), []);
  const notices = useApi(() => residentPortalApi.vacateRequests(), []);
  const pending = notices.data?.find((n) => n.status === 'PENDING');
  const approved = notices.data?.find((n) => n.status === 'APPROVED');

  const withdraw = async () => {
    try {
      await residentPortalApi.withdrawNotice(withdrawing.id);
      notify('Your notice has been withdrawn.', 'success');
      notices.reload();
    } catch (e) {
      notify(errorMessage(e), 'danger');
    } finally {
      setWithdrawing(null);
    }
  };

  return (
    <>
      <ResidentPageHeader title="My stay"
        subtitle="Your details, your password, and how to tell the hostel you are leaving." />

      <div className="row g-3">
      <div className="col-12 col-xl-6">
        <AsyncContent loading={stay.loading || profile.loading} error={stay.error || profile.error}
          onRetry={() => { stay.reload(); profile.reload(); }}>
          {stay.data && profile.data && (
            <section className="hh-res-card h-100">
              <div className="hh-res-card-head">
                <h2>Your details</h2>
                <div className="d-flex align-items-center gap-2">
                  <StatusBadge value={stay.data.status} />
                  {!user?.readOnly && (
                    <button type="button" className="btn btn-sm btn-outline-primary"
                      onClick={() => setEditing(true)}>
                      <Icon className="bi bi-pencil me-1" />Edit
                    </button>
                  )}
                </div>
              </div>

              <PhotoRow profile={profile.data} readOnly={user?.readOnly} notify={notify}
                onDone={profile.reload} />

              <dl className="hh-res-dl">
                <Row label="Name" value={profile.data.fullName} />
                <Row label="Mobile" value={profile.data.mobile} />
                <Row label="ID document"
                  value={profile.data.idDocumentType
                    ? `${profile.data.idDocumentType}${profile.data.idDocumentNumber ? ` · ${profile.data.idDocumentNumber}` : ''}`
                    : '—'} />
              </dl>
              <p className="small text-muted-hh">
                Your name, mobile number and ID details are kept by the hostel — ask them to correct these.
              </p>

              <dl className="hh-res-dl">
                <Row label="Email" value={profile.data.email} />
                <Row label="Other mobile" value={profile.data.alternateMobile} />
                <Row label="Date of birth" value={date(profile.data.dateOfBirth)} />
                <Row label="Gender" value={GENDERS.find((g) => g.value === profile.data.gender)?.label} />
                <Row label="Occupation" value={profile.data.occupation} />
                <Row label="Address" value={profile.data.address} />
                <Row label="Emergency contact"
                  value={profile.data.emergencyContactName
                    ? `${profile.data.emergencyContactName}${profile.data.emergencyContactPhone ? ` · ${profile.data.emergencyContactPhone}` : ''}`
                    : '—'} />
                <Row label="Guardian"
                  value={profile.data.guardianName
                    ? `${profile.data.guardianName}${profile.data.guardianRelation ? ` (${profile.data.guardianRelation})` : ''}${profile.data.guardianPhone ? ` · ${profile.data.guardianPhone}` : ''}`
                    : '—'} />
              </dl>

              <dl className="hh-res-dl">
                <Row label="Hostel" value={stay.data.hostelName} />
                <Row label="Room" value={stay.data.roomNumber ? `${stay.data.roomNumber}${stay.data.bedLabel ? ` · Bed ${stay.data.bedLabel}` : ''}` : '—'} />
                <Row label="Staying since" value={date(stay.data.admissionDate)} />
                <Row label="Monthly rent" value={money(stay.data.monthlyRent)} />
              </dl>
            </section>
          )}
        </AsyncContent>
      </div>

      <div className="col-12 col-xl-6">
        <section className="hh-res-card h-100">
          <div className="hh-res-card-head"><h2>Leaving</h2></div>
          <AsyncContent loading={notices.loading} error={notices.error} onRetry={notices.reload}>
            {approved && (
              <div className="alert alert-success py-2 small">
                <Icon className="bi bi-check-circle me-1" />
                Your notice is approved. Your last day is <strong>{date(approved.approvedCheckoutDate)}</strong>.
              </div>
            )}
            {pending && (
              <div className="alert alert-info py-2 small d-flex justify-content-between align-items-center gap-2">
                <span>
                  You have asked to leave on <strong>{date(pending.requestedCheckoutDate)}</strong>.
                  Waiting for the hostel to confirm.
                </span>
                <button type="button" className="btn btn-sm btn-outline-secondary"
                  onClick={() => setWithdrawing(pending)}>Withdraw</button>
              </div>
            )}
            {!pending && !approved && !user?.readOnly && (
              <>
                <p className="small text-muted-hh">
                  Planning to move out? Let the hostel know so they can plan, and so your dues can be settled.
                </p>
                <button type="button" className="btn btn-outline-primary"
                  onClick={() => setGiving(true)}>Give notice</button>
              </>
            )}
  
            {notices.data?.filter((n) => !['PENDING', 'APPROVED'].includes(n.status)).map((n) => (
              <div key={n.id} className="border-top pt-2 mt-2 small d-flex justify-content-between">
                <span>Asked to leave on {date(n.requestedCheckoutDate)}</span>
                <StatusBadge value={n.status} />
              </div>
            ))}
          </AsyncContent>
        </section>
      </div>

      <div className="col-12 col-xl-6">
        <PasswordCard notify={notify} readOnly={user?.readOnly} />
      </div>

      {editing && (
        <ProfileModal
          profile={profile.data}
          notify={notify}
          onClose={() => setEditing(false)}
          onDone={() => {
            setEditing(false);
            notify('Your details are saved.', 'success');
            profile.reload();
          }}
        />
      )}

      {giving && (
        <NoticeModal
          onClose={() => setGiving(false)}
          onDone={() => {
            setGiving(false);
            notify('Notice sent. The hostel will confirm your last day.', 'success');
            notices.reload();
          }}
          notify={notify}
        />
      )}

      <ConfirmDialog
        show={!!withdrawing}
        title="Withdraw your notice?"
        message="The hostel will be told that you are staying after all."
        confirmLabel="Withdraw"
        onConfirm={withdraw}
        onClose={() => setWithdrawing(null)}
      />
      </div>
    </>
  );
}

/**
 * Lets a resident set a password so they can use the ordinary sign-in page instead of waiting for a
 * code each time. Optional on purpose: the one-time code stays available, and is the way back in for
 * anyone who forgets this, since most residents have no e-mail address for a reset link.
 */
function PasswordCard({ notify, readOnly }) {
  const [open, setOpen] = useState(false);
  const state = useApi(() => residentPortalApi.passwordState(), []);
  const hasPassword = !!state.data?.set;

  return (
    <section className="hh-res-card h-100">
      <div className="hh-res-card-head"><h2>Password</h2></div>
      <p className="small text-muted-hh">
        {hasPassword
          ? 'You can sign in with your mobile number and password. A one-time code still works too.'
          : 'Set a password to sign in without waiting for a code. You can always use a code instead.'}
      </p>
      {!readOnly && (
        <button type="button" className="btn btn-outline-primary btn-sm" onClick={() => setOpen(true)}>
          <Icon className="bi bi-key me-1" />{hasPassword ? 'Change password' : 'Set a password'}
        </button>
      )}
      {open && (
        <PasswordModal
          hasPassword={hasPassword}
          notify={notify}
          onClose={() => setOpen(false)}
          onDone={() => {
            setOpen(false);
            notify(hasPassword ? 'Your password has been changed.' : 'Password set. You can now sign in with it.', 'success');
            state.reload();
          }}
        />
      )}
    </section>
  );
}

function PasswordModal({ hasPassword, onClose, onDone, notify }) {
  const { register, handleSubmit, formState: { errors, isSubmitting } } = useForm();

  const submit = async (values) => {
    try {
      await residentPortalApi.setPassword(values);
      onDone();
    } catch (e) {
      notify(errorMessage(e), 'danger');
    }
  };

  return (
    <Modal show title={hasPassword ? 'Change your password' : 'Set a password'} onClose={onClose}>
      <form onSubmit={handleSubmit(submit)} noValidate>
        {hasPassword && (
          <div className="mb-3">
            <label className="form-label" htmlFor="currentPassword">Current password</label>
            <input id="currentPassword" type="password" className="form-control" autoComplete="current-password"
              {...register('currentPassword', { required: 'Enter your current password' })} />
            {errors.currentPassword && (
              <div className="text-danger small">{errors.currentPassword.message}</div>
            )}
          </div>
        )}
        <div className="mb-3">
          <label className="form-label" htmlFor="newPassword">New password</label>
          <input id="newPassword" type="password" className="form-control" autoComplete="new-password"
            {...register('newPassword', {
              required: 'Choose a password',
              pattern: {
                value: /^(?=.*[A-Za-z])(?=.*\d).{8,72}$/,
                message: 'At least 8 characters, with a letter and a number',
              },
            })} />
          {errors.newPassword && <div className="text-danger small">{errors.newPassword.message}</div>}
          <div className="form-text">At least 8 characters, including a letter and a number.</div>
        </div>
        <button className="btn btn-primary w-100" disabled={isSubmitting}>
          {isSubmitting ? 'Saving…' : hasPassword ? 'Change password' : 'Set password'}
        </button>
      </form>
    </Modal>
  );
}

/**
 * The resident's photo, with a way to change it.
 *
 * Served from `/api/resident/photo` through `AuthImage` rather than a plain `<img src>`, because
 * uploads are not public URLs and the request needs the bearer token.
 */
function PhotoRow({ profile, readOnly, notify, onDone }) {
  const inputRef = useRef(null);
  const [busy, setBusy] = useState(false);

  const pick = async (e) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    setBusy(true);
    try {
      await residentPortalApi.uploadPhoto(await downscaleImage(file));
      notify('Your photo is updated.', 'success');
      onDone();
    } catch (ex) {
      notify(errorMessage(ex), 'danger');
    } finally { setBusy(false); }
  };

  return (
    <div className="d-flex align-items-center gap-3 mb-3">
      <AuthImage src={profile.photoUrl} alt="" className="hh-res-photo"
        fallback={<span className="hh-res-photo hh-res-photo-empty">
          <Icon className="bi bi-person" aria-hidden="true" />
        </span>} />
      {!readOnly && (
        <>
          <input ref={inputRef} type="file" accept="image/*" hidden onChange={pick} />
          <button type="button" className="btn btn-sm btn-outline-secondary" disabled={busy}
            onClick={() => inputRef.current?.click()}>
            {busy ? 'Uploading…' : profile.photoUrl ? 'Change photo' : 'Add a photo'}
          </button>
        </>
      )}
    </div>
  );
}

/**
 * Lets a resident correct their own contact details.
 *
 * The form carries no name, mobile or ID field on purpose: the server's `ProfileRequest` has no such
 * field either, so those stay with the hostel. The mobile in particular is the portal login key.
 */
function ProfileModal({ profile, onClose, onDone, notify }) {
  const { register, handleSubmit, setError, setValue, watch, formState: { errors, isSubmitting } } = useForm({
    defaultValues: {
      email: profile.email || '',
      alternateMobile: profile.alternateMobile || '',
      dateOfBirth: profile.dateOfBirth || '',
      gender: profile.gender || '',
      occupation: profile.occupation || '',
      address: profile.address || '',
      emergencyContactName: profile.emergencyContactName || '',
      emergencyContactPhone: profile.emergencyContactPhone || '',
      guardianName: profile.guardianName || '',
      guardianPhone: profile.guardianPhone || '',
      guardianRelation: profile.guardianRelation || '',
    },
  });
  const { same: sameGuardian, setSame: setSameGuardian } = useSameAsEmergency(watch, setValue);

  const submit = async (values) => {
    try {
      await residentPortalApi.updateProfile(values);
      onDone();
    } catch (e) {
      if (!applyServerErrors(e, setError)) notify(errorMessage(e), 'danger');
    }
  };

  const phone = { pattern: { value: /^$|^[+]?[0-9 ]{10,15}$/, message: 'Enter a valid phone number' } };

  return (
    <Modal show title="Edit your details" onClose={onClose}>
      <form onSubmit={handleSubmit(submit)} noValidate>
        <FormField label="Email" name="email" type="email" register={register} errors={errors}
          rules={{ maxLength: { value: 150, message: 'Too long' } }} />
        <FormField label="Other mobile" name="alternateMobile" register={register} errors={errors}
          rules={phone} help="A second number the hostel can reach you on." />
        <FormField label="Date of birth" name="dateOfBirth" type="date" register={register} errors={errors} />
        <FormField label="Gender" name="gender" as="select" options={GENDERS}
          register={register} errors={errors} />
        <OccupationField register={register} errors={errors} watch={watch} setValue={setValue}
          rules={{ maxLength: { value: 100, message: 'Too long' } }} />
        <FormField label="Home address" name="address" as="textarea" register={register} errors={errors}
          rules={{ maxLength: { value: 500, message: 'Too long' } }} />

        <hr />
        <FormField label="Emergency contact name" name="emergencyContactName"
          register={register} errors={errors} rules={{ maxLength: { value: 150, message: 'Too long' } }} />
        <FormField label="Emergency contact phone" name="emergencyContactPhone"
          register={register} errors={errors} rules={phone} />

        <hr />
        <SameAsEmergencyCheck same={sameGuardian} setSame={setSameGuardian} id="portal-guardian-same" />
        <FormField label="Guardian name" name="guardianName" register={register} errors={errors}
          disabled={sameGuardian} rules={{ maxLength: { value: 150, message: 'Too long' } }} />
        <FormField label="Guardian phone" name="guardianPhone" register={register} errors={errors}
          disabled={sameGuardian} rules={phone} />
        <FormField label="Relation" name="guardianRelation" register={register} errors={errors}
          rules={{ maxLength: { value: 40, message: 'Too long' } }} help="Father, mother, spouse, and so on." />

        <button className="btn btn-primary w-100" disabled={isSubmitting}>
          {isSubmitting ? 'Saving…' : 'Save details'}
        </button>
      </form>
    </Modal>
  );
}

/** One line of the details list; rendered inside a <dl class="hh-res-dl">. */
function Row({ label, value }) {
  return (
    <div>
      <dt>{label}</dt>
      <dd>{value || '—'}</dd>
    </div>
  );
}

function NoticeModal({ onClose, onDone, notify }) {
  const { register, handleSubmit, formState: { errors, isSubmitting } } = useForm({
    // A month out is the usual notice, so it is the least surprising starting point.
    defaultValues: { requestedCheckoutDate: addDays(30) },
  });

  const submit = async (values) => {
    try {
      await residentPortalApi.giveNotice(values);
      onDone();
    } catch (e) {
      notify(errorMessage(e), 'danger');
    }
  };

  return (
    <Modal show title="Give notice" onClose={onClose}>
      <form onSubmit={handleSubmit(submit)} noValidate>
        <div className="mb-3">
          <label className="form-label" htmlFor="requestedCheckoutDate">Last day you will stay</label>
          <input id="requestedCheckoutDate" type="date" className="form-control" min={addDays(1)}
            {...register('requestedCheckoutDate', { required: 'Choose the day you plan to leave' })} />
          {errors.requestedCheckoutDate && (
            <div className="text-danger small">{errors.requestedCheckoutDate.message}</div>
          )}
        </div>
        <div className="mb-3">
          <label className="form-label" htmlFor="reason">Reason (optional)</label>
          <textarea id="reason" className="form-control" rows={3} maxLength={1000} {...register('reason')} />
        </div>
        <p className="small text-muted-hh">
          This is a request. The hostel will confirm your last day and settle any dues or deposit with you.
        </p>
        <button className="btn btn-primary w-100" disabled={isSubmitting}>
          {isSubmitting ? 'Sending…' : 'Send notice'}
        </button>
      </form>
    </Modal>
  );
}
