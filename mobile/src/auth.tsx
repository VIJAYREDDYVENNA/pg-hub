import { can } from '@hostelhub/shared/permissions';
import { createContext, ReactNode, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';
import { AppState } from 'react-native';
import {
  clearSession, endSession, errorMessage, isSessionAlive, loadSession, Portal, raw, refreshSession,
  saveSession, setExpiredHandler,
} from './api';

export type User = {
  roles: string[];
  permissions?: string[];
  fullName: string;
  readOnly?: boolean;
  [key: string]: any;
};

type Status = 'loading' | 'signedOut' | 'signedIn' | 'offline';

export type Auth = {
  status: Status;
  user: User | null;
  expired: boolean;
  offlineReason: string;
  restore: () => Promise<void>;
  signIn: (identifier: string, password: string) => Promise<void>;
  signOut: () => Promise<void>;
  requestCode: (mobile: string) => Promise<any>;
  verifyCode: (challengeId: string, code: string) => Promise<any>;
  selectProfile: (challengeId: string, selectionToken: string, residentId: number) => Promise<any>;
  /** Run before signing out, while the access token still works (push registration uses it). */
  beforeSignOut: { current: (() => Promise<void>) | null };
  isResident: boolean;
  isSuperAdmin: boolean;
  can: (permission: string) => boolean;
};

const SESSION_CHECK_MS = 30000;
const AuthContext = createContext<Auth>(null as unknown as Auth);

const residentUser = (resident: any): User => ({ ...resident, roles: ['RESIDENT'], permissions: [] });
const userFrom = (portal: Portal, data: any): User => (portal === 'resident' ? residentUser(data.resident) : data.user);

export function AuthProvider({ children }: { children: ReactNode }) {
  const [status, setStatus] = useState<Status>('loading');
  const [user, setUser] = useState<User | null>(null);
  const [expired, setExpired] = useState(false);
  const [offlineReason, setOfflineReason] = useState('');
  const beforeSignOut = useRef<(() => Promise<void>) | null>(null);

  const drop = useCallback((wasExpired: boolean) => {
    setUser(null);
    setExpired(wasExpired);
    setStatus('signedOut');
  }, []);

  const restore = useCallback(async () => {
    setStatus('loading');
    try {
      if (!(await loadSession())) {
        drop(false);
        return;
      }
      const { portal, data } = await refreshSession();
      setUser(userFrom(portal, data));
      setStatus('signedIn');
    } catch (e: any) {
      if (e?.response?.status === 401) {
        await clearSession();
        drop(true);
      } else {
        setOfflineReason(errorMessage(e));
        setStatus('offline');
      }
    }
  }, [drop]);

  useEffect(() => {
    setExpiredHandler(() => drop(true));
    restore();
  }, [drop, restore]);

  // Notice a session that ended elsewhere: on returning to the app, and now and then while it is open.
  useEffect(() => {
    if (status !== 'signedIn') return undefined;
    let cancelled = false;
    const check = async () => {
      if (AppState.currentState !== 'active' || (await isSessionAlive()) || cancelled) return;
      await clearSession();
      drop(true);
    };
    const timer = setInterval(check, SESSION_CHECK_MS);
    const listener = AppState.addEventListener('change', (state) => { if (state === 'active') check(); });
    return () => {
      cancelled = true;
      clearInterval(timer);
      listener.remove();
    };
  }, [status, drop]);

  const accept = useCallback(async (portal: Portal, data: any) => {
    await saveSession(portal, data);
    setExpired(false);
    setUser(userFrom(portal, data));
    setStatus('signedIn');
  }, []);

  const signIn = useCallback(async (identifier: string, password: string) => {
    const res = await raw.post('/auth/sign-in', { identifier, password });
    await accept(res.data.portal, res.data);
  }, [accept]);

  const requestCode = useCallback(async (mobile: string) =>
    (await raw.post('/resident/auth/otp', { mobile })).data, []);

  /** Resolves to the stays to choose from when one number has more than one, otherwise signs in. */
  const finishResident = useCallback(async (data: any) => {
    if (!data.accessToken) return { choices: data.choices, selectionToken: data.selectionToken };
    await accept('resident', data);
    return null;
  }, [accept]);

  const verifyCode = useCallback(async (challengeId: string, code: string) =>
    finishResident((await raw.post('/resident/auth/verify', { challengeId, code })).data), [finishResident]);

  const selectProfile = useCallback(async (challengeId: string, selectionToken: string, residentId: number) =>
    finishResident((await raw.post('/resident/auth/select', { challengeId, selectionToken, residentId })).data),
  [finishResident]);

  const signOut = useCallback(async () => {
    try { await beforeSignOut.current?.(); } catch { /* signing out must not fail on this */ }
    await endSession();
    drop(false);
  }, [drop]);

  const value = useMemo<Auth>(() => ({
    status, user, expired, offlineReason, restore, signIn, signOut, requestCode, verifyCode, selectProfile,
    beforeSignOut,
    isResident: !!user?.roles?.includes('RESIDENT'),
    isSuperAdmin: !!user?.roles?.includes('SUPER_ADMIN'),
    can: (permission: string) => can(user, permission),
  }), [status, user, expired, offlineReason, restore, signIn, signOut, requestCode, verifyCode, selectProfile]);

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export const useAuth = (): Auth => useContext(AuthContext);
