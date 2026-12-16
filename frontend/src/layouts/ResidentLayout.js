import { useEffect } from 'react';
import { NavLink, Outlet, useLocation } from 'react-router-dom';
import { useAuth } from '../context/AuthContext';
import useApi from '../hooks/useApi';
import { residentPortalApi } from '../services/endpoints';
import Icon from '../components/common/Icon';

const NAV = [
  { to: '/resident', end: true, icon: 'bi-house-door', label: 'Home' },
  { to: '/resident/payments', icon: 'bi-wallet2', label: 'Rent & bills' },
  { to: '/resident/complaints', icon: 'bi-tools', label: 'Issues' },
  { to: '/resident/documents', icon: 'bi-folder2-open', label: 'Documents', badge: 'documents' },
  { to: '/resident/notices', icon: 'bi-megaphone', label: 'Notices' },
  { to: '/resident/stay', icon: 'bi-person', label: 'My stay' },
];

/** First name only: the rail is narrow, and "Hi Asha" reads better than the full legal name. */
const firstName = (full) => String(full || '').trim().split(/\s+/)[0] || '';

/**
 * Shell for the resident app.
 *
 * <p>The navigation is written once and placed by CSS: a fixed bottom bar on a phone, and from 992px a
 * sticky left rail beside the content. Residents open this on both, so neither is a stretched version
 * of the other — on a laptop the rail gives the page a left edge to sit against instead of leaving one
 * narrow column adrift in the middle of the screen.
 */
export default function ResidentLayout() {
  const { user, logout } = useAuth();
  const location = useLocation();
  useEffect(() => { window.scrollTo(0, 0); }, [location.pathname]);

  // Re-read on every navigation so the badge clears as soon as the resident has sent everything,
  // rather than sitting there stale until a full reload.
  const pending = useApi(() => residentPortalApi.documentSummary(), [location.pathname]);
  const pendingDocs = pending.data?.pending || 0;

  return (
    <div className="hh-resident-shell">
      <header className="hh-resident-topbar">
        <div className="hh-resident-identity">
          <span className="hh-resident-logo" aria-hidden="true">
            <Icon className="bi bi-house-heart-fill" />
          </span>
          <span className="hh-resident-who">
            <span className="hh-resident-eyebrow">My hostel</span>
            <span className="hh-resident-greeting">{firstName(user?.fullName) || 'Welcome'}</span>
            {user?.readOnly && (
              <span className="hh-resident-note">Your stay has ended — you can still view your records</span>
            )}
          </span>
        </div>

        <nav className="hh-resident-nav" aria-label="Resident sections">
          {NAV.map((item) => (
            <NavLink key={item.to} to={item.to} end={item.end}>
              <span className="hh-resident-nav-icon">
                <Icon className={`bi ${item.icon}`} />
                {item.badge === 'documents' && pendingDocs > 0 && (
                  <span className="hh-resident-nav-badge"
                    aria-label={`${pendingDocs} document${pendingDocs === 1 ? '' : 's'} to send`}>
                    {pendingDocs}
                  </span>
                )}
              </span>
              <span>{item.label}</span>
            </NavLink>
          ))}
        </nav>

        {/* On a phone this sits in the header row; in the rail it is pushed to the bottom. */}
        <div className="hh-resident-rail-foot">
          <button type="button" className="btn btn-sm btn-outline-secondary hh-resident-signout" onClick={logout}>
            <Icon className="bi bi-box-arrow-right" />
            <span className="hh-resident-signout-label">Sign out</span>
          </button>
        </div>
      </header>

      <main className="hh-content" id="main">
        <Outlet />
      </main>
    </div>
  );
}
