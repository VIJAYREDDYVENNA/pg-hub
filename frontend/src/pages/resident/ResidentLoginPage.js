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
  const { requestResidentCode, verifyResidentCode, selectResidentProfile } = useAuth();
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
            {/* Only ever present outside production: a test number, or messages are simulated. */}
            {challenge?.devCode && (
              <div className="alert alert-warning py-2 mt-2 small" role="status">
                <Icon className="bi bi-cone-striped me-1" />
                Test sign-in: nothing was sent to this number. Your code is
                {' '}<strong>{challenge.devCode}</strong>.
              </div>
            )}
            <button className="btn btn-primary w-100 mt-3" disabled={busy || code.length < 6}>
              {busy ? 'Checking…' : 'Sign in'}
            </button>
            <div className="d-flex flex-wrap justify-content-between align-items-center gap-3 mt-3">
              <button type="button" className="btn btn-link btn-sm p-0 text-decoration-none text-nowrap"
                onClick={() => { setStep('mobile'); setCode(''); }}>
                Change number
              </button>
              <button type="button" className="btn btn-link btn-sm p-0 text-decoration-none text-nowrap" disabled={resendIn > 0 || busy}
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
      </div>
    </AuthShell>
  );
}
