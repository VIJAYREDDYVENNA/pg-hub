import { useEffect, useState } from 'react';
import { useForm } from 'react-hook-form';
import { Link, Navigate, useLocation, useNavigate } from 'react-router-dom';
import { useAuth } from '../../context/AuthContext';
import { errorMessage } from '../../services/apiClient';
import { LoginCityscape } from '../../components/common/Illustrations';
import Icon from '../../components/common/Icon';

/** Shared two-panel layout for login / forgot / reset password. */
export function AuthShell({ children }) {
  return (
    <div className="hh-auth">
      <section className="hh-auth-hero" aria-hidden="true">
        <span className="hh-auth-blob a" /><span className="hh-auth-blob b" />
        <div className="hh-auth-hero-content">
          <div className="hh-auth-brand">
            <span className="hh-brand-logo"><Icon className="bi bi-house-heart-fill" /></span>
            <span><span className="d-block fw-bold fs-4 lh-1">HostelHub</span><span className="small opacity-75">Stay Together, Grow Together</span></span>
          </div>
          <h1>Every hostel, room &amp; bed <span>at a single glance.</span></h1>
          <p>Live occupancy, upcoming vacancies, rent collection and WhatsApp reminders for all your hostels in one warm, simple dashboard.</p>
          <div className="hh-hero-feature"><Icon className="bi bi-building" />Interactive building &amp; floor plans</div>
          <div className="hh-hero-feature"><Icon className="bi bi-calendar2-week" />Vacancy forecast for 7, 15 and 30 days</div>
          <div className="hh-hero-feature"><Icon className="bi bi-shield-check" />Secure, role-based access for your staff</div>
        </div>
        <div className="hh-float hh-glass f1"><span className="ic text-success"><Icon className="bi bi-pie-chart-fill" /></span><span><strong>Live occupancy</strong><small>updated with every admission</small></span></div>
        <div className="hh-float hh-glass f2"><span className="ic" style={{ color: '#FF5A0A' }}><Icon className="bi bi-currency-rupee" /></span><span><strong>Rent &amp; receipts</strong><small>partial, advance &amp; overdue</small></span></div>
        <div className="hh-float hh-glass f3"><span className="ic" style={{ color: '#25D366' }}><Icon className="bi bi-whatsapp" /></span><span><strong>WhatsApp reminders</strong><small>with resident consent</small></span></div>
        <div className="hh-auth-art"><LoginCityscape /></div>
      </section>
      <section className="hh-auth-form"><div className="hh-auth-card">{children}</div></section>
    </div>
  );
}

// Written as a conditional so the passwords are not even present in a production bundle
const DEMO = process.env.NODE_ENV === 'production' ? [] : [
  { label: 'Super Admin', identifier: 'superadmin@hostelhub.dev', password: 'Admin@12345' },
  {
    label: 'Owner',
    // Your own test owner from frontend/.env, else the one the sample data creates.
    identifier: process.env.REACT_APP_DEV_OWNER_EMAIL || 'owner@hostelhub.dev',
    password: process.env.REACT_APP_DEV_OWNER_PASSWORD || 'Owner@123',
  },
  { label: 'Manager', identifier: 'manager@hostelhub.dev', password: 'Manager@123' },
];

/** Where a signed-in user belongs, used when someone who is already in opens the sign-in page. */
const homeFor = (user) => {
  if (user?.roles?.includes('RESIDENT')) return '/resident';
  if (user?.roles?.includes('SUPER_ADMIN')) return '/super-admin/dashboard';
  return '/';
};

/**
 * The one sign-in page: owners, managers, the platform administrator and residents.
 *
 * <p>Nobody has to know which door is theirs — the identifier decides. An e-mail address is a staff
 * account, a mobile number is a resident, and the backend returns the matching session along with
 * where to go next. Residents who have not set a password can switch to a one-time code instead.
 */
export default function LoginPage() {
  const { user, signIn, expired } = useAuth();
  const navigate = useNavigate();
  const location = useLocation();
  const [error, setError] = useState(null);
  const [show, setShow] = useState(false);
  const { register, handleSubmit, setValue, watch, formState: { errors, isSubmitting } } = useForm({
    defaultValues: { identifier: '', password: '' },
  });

  // Arriving from an old /super-admin/login or /resident/login link can pre-fill the form.
  useEffect(() => {
    const pre = location.state?.prefill;
    if (pre) { setValue('identifier', pre.identifier || pre.email || ''); setValue('password', pre.password || ''); }
  }, [location.state, setValue]);

  if (user) return <Navigate to={location.state?.from || homeFor(user)} replace />;

  const identifier = watch('identifier') || '';
  // Shown once it is clear they are not typing an e-mail address, so residents are offered the code.
  const looksLikeMobile = identifier.replace(/\D/g, '').length >= 6 && !identifier.includes('@');

  const onSubmit = async (values) => {
    setError(null);
    try {
      const { home } = await signIn(values.identifier.trim(), values.password);
      navigate(location.state?.from || home, { replace: true });
    } catch (e) {
      setError(errorMessage(e, 'Unable to sign in'));
    }
  };

  return (
    <AuthShell>
      <div className="d-flex align-items-center gap-2 mb-4 d-lg-none">
        <span className="hh-brand-logo" style={{ background: 'linear-gradient(135deg,#FF7A2E,#E84900)' }}><Icon className="bi bi-house-heart-fill" /></span>
        <span><span className="d-block fw-bold fs-5 lh-1">HostelHub</span><span className="small text-muted-hh">Stay Together, Grow Together</span></span>
      </div>
      <span className="hh-auth-chip mb-3"><Icon className="bi bi-stars" />Welcome back</span>
      <h2 className="fw-bold mb-1" style={{ fontSize: '1.65rem' }}>Sign in to your account</h2>
      <p className="text-muted-hh mb-4 small">
        Owners, managers and residents all sign in here.
      </p>
      {expired && !error && <div className="alert alert-warning py-2 small"><Icon className="bi bi-clock-history me-2" />Your session expired. Please sign in again.</div>}
      {error && <div className="alert alert-danger py-2 small" role="alert"><Icon className="bi bi-exclamation-circle me-2" />{error}</div>}
      <form onSubmit={handleSubmit(onSubmit)} noValidate>
        <div className="mb-3">
          <label htmlFor="identifier" className="form-label">Email address or mobile number</label>
          <div className="input-icon">
            <Icon className="bi bi-person" />
            <input id="identifier" type="text" autoComplete="username" placeholder="you@example.com or 9876543210"
              className={`form-control form-control-lg ${errors.identifier ? 'is-invalid' : ''}`}
              {...register('identifier', { required: 'Enter your email address or mobile number' })} />
          </div>
          {errors.identifier && <div className="invalid-feedback d-block">{errors.identifier.message}</div>}
          <div className="form-text">Staff use their email address. Residents use their mobile number.</div>
        </div>
        <div className="mb-2">
          <label htmlFor="password" className="form-label">Password</label>
          <div className="input-icon position-relative">
            <Icon className="bi bi-lock" />
            <input id="password" type={show ? 'text' : 'password'} autoComplete="current-password" placeholder="••••••••"
              className={`form-control form-control-lg pe-5 ${errors.password ? 'is-invalid' : ''}`} {...register('password', { required: 'Enter your password' })} />
            <button type="button" className="btn btn-link position-absolute end-0 top-50 translate-middle-y text-muted-hh" style={{ zIndex: 5 }}
              onClick={() => setShow((s) => !s)} aria-label={show ? 'Hide password' : 'Show password'}>
              <Icon className={`bi ${show ? 'bi-eye-slash' : 'bi-eye'}`} />
            </button>
          </div>
          {errors.password && <div className="invalid-feedback d-block">{errors.password.message}</div>}
        </div>
        <div className="d-flex justify-content-between align-items-center mb-4 mt-3">
          <span className="small text-muted-hh"><Icon className="bi bi-shield-lock me-1" />Secure sign-in</span>
          <Link to="/forgot-password" className="small fw-medium">Forgot password?</Link>
        </div>
        <button type="submit" className="btn btn-primary btn-lg w-100 py-3" disabled={isSubmitting}>
          {isSubmitting ? <span className="spinner-border spinner-border-sm me-2" /> : <Icon className="bi bi-box-arrow-in-right me-2" />}Sign in
        </button>
      </form>

      {/* Residents need not have a password at all, and have no e-mail for a reset link, so the
          one-time code is both their first way in and their way back after forgetting one. */}
      <div className={`text-center mt-3 ${looksLikeMobile ? '' : 'opacity-75'}`}>
        <Link to="/resident/code" state={{ mobile: looksLikeMobile ? identifier.trim() : '' }}
          className="small fw-medium">
          <Icon className="bi bi-chat-dots me-1" />
          Resident? Sign in with a one-time code instead
        </Link>
      </div>
      {process.env.NODE_ENV !== 'production' && (
        <div className="hh-demo-box mt-4">
          <div className="fw-semibold mb-2"><Icon className="bi bi-info-circle me-1" />Development accounts</div>
          <div className="d-flex flex-wrap gap-2">
            {DEMO.map((d) => (
              <button key={d.identifier} type="button" onClick={() => {
                setValue('identifier', d.identifier); setValue('password', d.password);
              }}>
                {d.label}
              </button>
            ))}
          </div>
          <div className="text-muted-hh mt-2" style={{ fontSize: '.72rem' }}>
            Click to fill the form, then press Sign in. For a resident, use the one-time code link above.
          </div>
        </div>
      )}
      <p className="text-center text-muted-hh small mt-4 mb-0">© {new Date().getFullYear()} HostelHub</p>
    </AuthShell>
  );
}
