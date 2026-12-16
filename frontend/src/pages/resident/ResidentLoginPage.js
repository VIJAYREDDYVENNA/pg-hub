import { useEffect, useState } from 'react';
import { Link, useLocation, useNavigate } from 'react-router-dom';
import { useAuth } from '../../context/AuthContext';
import { errorMessage } from '../../services/apiClient';
import { residentPortalApi } from '../../services/endpoints';
import { AuthShell } from '../auth/LoginPage';
import Icon from '../../components/common/Icon';

/**
 * Resident sign-in: mobile number, then the code sent over WhatsApp. No password anywhere.
 *
 * Three steps, because one number can belong to residents of two different PGs — in that case the
 * backend returns a list to choose from once the code has been checked.
 */
export default function ResidentLoginPage() {
  const { requestResidentCode, verifyResidentCode, selectResidentProfile, devResidentSignIn } = useAuth();
  const navigate = useNavigate();
  const location = useLocation();

  const [step, setStep] = useState('mobile');
  // Carried over when they started typing their number on the shared sign-in page.
  const [mobile, setMobile] = useState(location.state?.mobile || '');
  const [code, setCode] = useState('');
  const [challenge, setChallenge] = useState(null);
  const [choices, setChoices] = useState([]);
  const [selectionToken, setSelectionToken] = useState(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState(null);
  const [resendIn, setResendIn] = useState(0);

  useEffect(() => {
    if (resendIn <= 0) return undefined;
    const t = setTimeout(() => setResendIn((s) => s - 1), 1000);
    return () => clearTimeout(t);
  }, [resendIn]);

  const askForCode = async (e) => {
    e?.preventDefault();
    setBusy(true);
    setError(null);
    try {
      const res = await requestResidentCode(mobile);
      setChallenge(res);
      setResendIn(res.resendAfterSeconds || 60);
      setStep('code');
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setBusy(false);
    }
  };

  const submitCode = async (e) => {
    e.preventDefault();
    setBusy(true);
    setError(null);
    try {
      const res = await verifyResidentCode(challenge.challengeId, code);
      if (res.choices) {
        setChoices(res.choices);
        setSelectionToken(res.selectionToken);
        setStep('choose');
      } else {
        navigate('/resident', { replace: true });
      }
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setBusy(false);
    }
  };

  const choose = async (residentId) => {
    setBusy(true);
    setError(null);
    try {
      await selectResidentProfile(challenge.challengeId, selectionToken, residentId);
      navigate('/resident', { replace: true });
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setBusy(false);
    }
  };

  return (
    <AuthShell>
      <div className="hh-auth-form">
        <h2 className="h4 mb-1">Resident sign-in</h2>
        <p className="text-muted-hh small mb-4">
          Enter the mobile number your hostel has on record. We will send you a code on WhatsApp.
        </p>

        {error && <div className="alert alert-danger py-2" role="alert">{error}</div>}

        {step === 'mobile' && (
          <form onSubmit={askForCode} noValidate>
            <label className="form-label" htmlFor="mobile">Mobile number</label>
            <input id="mobile" className="form-control form-control-lg" inputMode="tel" autoComplete="tel"
              value={mobile} onChange={(e) => setMobile(e.target.value)} placeholder="9876543210" required />
            <button className="btn btn-primary w-100 mt-3" disabled={busy || !mobile.trim()}>
              {busy ? 'Sending…' : 'Send code'}
            </button>
          </form>
        )}

        {step === 'code' && (
          <form onSubmit={submitCode} noValidate>
            <label className="form-label" htmlFor="code">Six-digit code</label>
            <input id="code" className="form-control form-control-lg text-center" inputMode="numeric"
              autoComplete="one-time-code" maxLength={6} value={code}
              onChange={(e) => setCode(e.target.value.replace(/\D/g, ''))} required />
            {/* Only ever present when messages are simulated, i.e. in development. */}
            {challenge?.devCode && (
              <div className="alert alert-warning py-2 mt-2 small" role="status">
                <Icon className="bi bi-cone-striped me-1" />
                Messages are simulated, so nothing was actually sent. Your code is
                {' '}<strong>{challenge.devCode}</strong>.
              </div>
            )}
            <button className="btn btn-primary w-100 mt-3" disabled={busy || code.length < 6}>
              {busy ? 'Checking…' : 'Sign in'}
            </button>
            <div className="d-flex justify-content-between mt-3 small">
              <button type="button" className="btn btn-link p-0"
                onClick={() => { setStep('mobile'); setCode(''); }}>
                Change number
              </button>
              <button type="button" className="btn btn-link p-0" disabled={resendIn > 0 || busy}
                onClick={askForCode}>
                {resendIn > 0 ? `Resend in ${resendIn}s` : 'Resend code'}
              </button>
            </div>
          </form>
        )}

        {step === 'choose' && (
          <div>
            <p className="small text-muted-hh">This number is used at more than one place. Which is you?</p>
            <div className="list-group">
              {choices.map((c) => (
                <button key={c.residentId} type="button" className="list-group-item list-group-item-action"
                  disabled={busy} onClick={() => choose(c.residentId)}>
                  <div className="fw-semibold">{c.residentName}</div>
                  <div className="small text-muted-hh">{c.hostelName}</div>
                </button>
              ))}
            </div>
          </div>
        )}

        <div className="text-center mt-3">
          <Link to="/login" className="small fw-medium">
            <Icon className="bi bi-arrow-left me-1" />Back to sign in
          </Link>
        </div>

        <DevSignIn onSignIn={devResidentSignIn} onDone={() => navigate('/resident', { replace: true })}
          onError={setError} />
      </div>
    </AuthShell>
  );
}

/**
 * A way in while WhatsApp codes cannot actually be delivered — a Meta authentication template has to be
 * approved first. The endpoint behind this 404s unless `app.resident-portal.dev-login` is on and the
 * profile is not prod, so in a real deployment this renders nothing at all.
 *
 * Only residents a manager or owner has already given access to are listed: the supervisor's decision is
 * still part of what you are testing, it is only the code that is skipped.
 */
function DevSignIn({ onSignIn, onDone, onError }) {
  const [residents, setResidents] = useState(null);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    let live = true;
    residentPortalApi.devResidents()
      .then((list) => { if (live) setResidents(list); })
      .catch(() => { if (live) setResidents(null); });
    return () => { live = false; };
  }, []);

  if (residents === null) return null;

  const signIn = async (residentId) => {
    setBusy(true);
    try {
      await onSignIn(residentId);
      onDone();
    } catch (e) {
      onError(errorMessage(e));
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="mt-4 pt-3 border-top">
      <div className="d-flex align-items-center gap-2 small text-muted-hh mb-2">
        <Icon className="bi bi-cone-striped" />
        <span><strong>Developer sign-in.</strong> No code is checked. Not available in production.</span>
      </div>
      {residents.length === 0 ? (
        <p className="small text-muted-hh mb-0">
          No resident has app access yet. Open a resident in the main app, go to the <strong>Stay</strong>
          {' '}tab and turn on <strong>Resident app</strong> — that is what a supervisor does — then come back here.
        </p>
      ) : (
        <div className="list-group">
          {residents.map((r) => (
            <button key={r.residentId} type="button" className="list-group-item list-group-item-action py-2"
              disabled={busy} onClick={() => signIn(r.residentId)}>
              <div className="fw-semibold">
                {r.fullName}
                {r.readOnly && <span className="badge hh-badge hh-badge-secondary ms-2">checked out</span>}
              </div>
              <div className="small text-muted-hh">
                {r.hostelName}{r.roomNumber ? ` · Room ${r.roomNumber}` : ''} · {r.mobile}
              </div>
            </button>
          ))}
        </div>
      )}
    </div>
  );
}
