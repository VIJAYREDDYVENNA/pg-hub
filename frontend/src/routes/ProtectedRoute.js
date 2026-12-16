import { Navigate, useLocation } from 'react-router-dom';
import { useAuth } from '../context/AuthContext';
import { LoadingState } from '../components/common/States';
import Icon from '../components/common/Icon';

/**
 * Requires a signed-in user; optionally a permission (`perm`), the owner role (`ownerOnly`) or the platform
 * super-admin area (`superAdmin`). There are three portals — staff (owners and managers), super admin and
 * residents — and each is redirected to its own home when it opens another's URL. The backend enforces the
 * same rules on every API call; in the resident case by refusing a resident token on any staff endpoint.
 */
export default function ProtectedRoute({ children, perm, ownerOnly = false, superAdmin = false }) {
  const { user, initializing, can, isOwner, isSuperAdmin, isResident } = useAuth();
  const location = useLocation();
  if (initializing) return <LoadingState label="Checking your session…" />;
  if (!user) {
    return <Navigate to="/login" replace
      state={{ from: location.pathname + location.search }} />;
  }
  if (isResident) return <Navigate to="/resident" replace />;
  if (superAdmin && !isSuperAdmin) return <Navigate to="/" replace />;
  if (!superAdmin && isSuperAdmin) return <Navigate to="/super-admin/dashboard" replace />;
  if ((perm && !can(perm)) || (ownerOnly && !isOwner)) {
    return (
      <div className="hh-card hh-state py-5 m-3">
        <Icon className="bi bi-shield-lock fs-1 text-muted-hh" />
        <h2 className="h5 mt-2">You don't have access to this page</h2>
        <p className="text-muted-hh mb-0">
          {ownerOnly ? 'Only the account owner can open this page.' : 'Ask the owner to grant you the required permission.'}
        </p>
      </div>
    );
  }
  return children;
}

/** Guards the resident app. A staff user who opens a /resident URL is sent back to their own dashboard. */
export function ResidentRoute({ children }) {
  const { user, initializing, isResident } = useAuth();
  const location = useLocation();
  if (initializing) return <LoadingState label="Checking your session…" />;
  if (!user) {
    return <Navigate to="/login" replace state={{ from: location.pathname + location.search }} />;
  }
  if (!isResident) return <Navigate to="/" replace />;
  return children;
}
