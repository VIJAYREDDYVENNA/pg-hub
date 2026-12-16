import { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react';
import { authApi, residentPortalApi } from '../services/endpoints';
import { isSessionAlive, restoreSession, setAccessToken, setAuthMode, setSessionExpiredHandler } from '../services/apiClient';

const AuthContext = createContext(null);
const SESSION_CHECK_MS = 10000;

export function AuthProvider({ children }) {
  const [user, setUser] = useState(null);
  const [initializing, setInitializing] = useState(true);
  const [expired, setExpired] = useState(false);

  useEffect(() => {
    setSessionExpiredHandler(() => { setUser(null); setExpired(true); });
    // Restore the session from the HttpOnly refresh cookie (if any) on page load, staff or resident.
    restoreSession()
      .then((data) => setUser(data.user || toResidentUser(data.resident)))
      .catch(() => setUser(null))
      .finally(() => setInitializing(false));
  }, []);

  // While signed in, notice a session that ended (backend restart, expiry, sign-out elsewhere) even if the
  // user is idle. ProtectedRoute then takes them to the sign-in page.
  const signedIn = !!user;
  useEffect(() => {
    if (!signedIn) return undefined;
    let cancelled = false;
    const check = async () => {
      if (await isSessionAlive() || cancelled) return;
      setAccessToken(null);
      setUser(null);
      setExpired(true);
    };
    const timer = setInterval(check, SESSION_CHECK_MS);
    window.addEventListener('focus', check);
    return () => {
      cancelled = true;
      clearInterval(timer);
      window.removeEventListener('focus', check);
    };
  }, [signedIn]);

  /**
   * The one sign-in for every kind of account. The backend works out from the identifier whether this
   * is a staff e-mail address or a resident's mobile number and returns the matching session, so there
   * is nothing for the caller to choose. Returns where the browser should go next.
   */
  const signIn = useCallback(async (identifier, password) => {
    const resident = !String(identifier).includes('@');
    // Set before the call: a resident session must not be refreshed against the staff endpoint.
    setAuthMode(resident ? 'resident' : 'staff');
    let data;
    try {
      data = await authApi.signIn(identifier, password);
    } catch (e) {
      setAuthMode('staff');
      throw e;
    }
    setAccessToken(data.accessToken);
    setExpired(false);

    if (data.portal === 'resident') {
      setAuthMode('resident');
      const me = toResidentUser(data.resident);
      setUser(me);
      return { user: me, home: '/resident' };
    }
    setAuthMode('staff');
    setUser(data.user);
    const home = data.user?.roles?.includes('SUPER_ADMIN') ? '/super-admin/dashboard' : '/';
    return { user: data.user, home };
  }, []);

  /** Step one of resident sign-in: ask for a code. Always succeeds, whether or not the number is known. */
  const requestResidentCode = useCallback(async (mobile) => {
    setAuthMode('resident');
    return residentPortalApi.requestCode(mobile);
  }, []);

  /**
   * Step two. Returns `{ choices, selectionToken }` instead of signing in when one number belongs to
   * residents of more than one PG, in which case the caller follows up with selectResidentProfile.
   */
  const verifyResidentCode = useCallback(async (challengeId, code) => {
    const data = await residentPortalApi.verifyCode(challengeId, code);
    return finishResidentSignIn(data, setAccessToken, setExpired, setUser);
  }, []);

  const selectResidentProfile = useCallback(async (challengeId, selectionToken, residentId) => {
    const data = await residentPortalApi.selectProfile(challengeId, selectionToken, residentId);
    return finishResidentSignIn(data, setAccessToken, setExpired, setUser);
  }, []);

  /** Development only: signs in as a resident without a code. The endpoint 404s unless switched on. */
  const devResidentSignIn = useCallback(async (residentId) => {
    setAuthMode('resident');
    const data = await residentPortalApi.devSignIn(residentId);
    return finishResidentSignIn(data, setAccessToken, setExpired, setUser);
  }, []);

  const logout = useCallback(async () => {
    const resident = !!user?.roles?.includes('RESIDENT');
    try {
      await (resident ? residentPortalApi.logout() : authApi.logout());
    } catch (e) { /* ignore */ }
    setAccessToken(null);
    setUser(null);
  }, [user]);

  const reloadUser = useCallback(async () => {
    const me = await authApi.me();
    setUser(me);
    return me;
  }, []);

  const value = useMemo(() => ({
    user,
    initializing,
    expired,
    signIn,
    logout,
    reloadUser,
    requestResidentCode,
    verifyResidentCode,
    selectResidentProfile,
    devResidentSignIn,
    isOwner: !!user?.roles?.includes('OWNER'),
    isManager: !!user?.roles?.includes('MANAGER'),
    isSuperAdmin: !!user?.roles?.includes('SUPER_ADMIN'),
    isResident: !!user?.roles?.includes('RESIDENT'),
    // Residents hold no permissions at all, so this is false for them, which is what we want.
    can: (perm) => !!user && (user.roles?.includes('OWNER') || user.permissions?.includes(perm)),
  }), [user, initializing, expired, signIn, logout, reloadUser,
    requestResidentCode, verifyResidentCode, selectResidentProfile, devResidentSignIn]);

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

/** Shapes the resident session like a staff user so ProtectedRoute and useAuth stay uniform. */
function toResidentUser(resident) {
  if (!resident) return null;
  return { ...resident, roles: ['RESIDENT'], permissions: [] };
}

function finishResidentSignIn(data, setToken, setExpiredState, setUserState) {
  if (!data.accessToken) {
    // More than one resident uses this number; the caller shows the list.
    return { choices: data.choices, selectionToken: data.selectionToken };
  }
  setToken(data.accessToken);
  setExpiredState(false);
  const resident = toResidentUser(data.resident);
  setUserState(resident);
  return { user: resident };
}

export const useAuth = () => useContext(AuthContext);
