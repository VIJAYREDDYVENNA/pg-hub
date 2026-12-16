import { createApi } from '@hostelhub/shared/api/endpoints';
import { errorMessage, fieldErrors } from '@hostelhub/shared/api/errors';
import { attachSessionRefresh, checkSessionAlive, singleFlight } from '@hostelhub/shared/api/session';
import axios from 'axios';
import * as SecureStore from 'expo-secure-store';
import { API_URL } from './config';

export { errorMessage, fieldErrors };

export type Portal = 'staff' | 'resident';
type Stored = { portal: Portal; refreshToken: string };

const KEY = 'hostelhub.session';
const options = { baseURL: `${API_URL}/api`, timeout: 30000, headers: { 'X-Client': 'mobile' } };

/** For the sign-in calls, which carry their own credentials and must never trigger a refresh. */
export const raw = axios.create(options);
export const http = axios.create(options);

let accessToken: string | null = null;
let onExpired: () => void = () => {};

export const setExpiredHandler = (fn: () => void) => { onExpired = fn; };
export const authHeader = (): Record<string, string> => (accessToken
  ? { Authorization: `Bearer ${accessToken}`, 'X-Client': 'mobile' } : { 'X-Client': 'mobile' });

http.interceptors.request.use((config) => {
  if (accessToken) config.headers.Authorization = `Bearer ${accessToken}`;
  return config;
});

const authPath = (portal: Portal) => (portal === 'resident' ? '/resident/auth' : '/auth');

/** The refresh token lives in the device keystore and nowhere else. */
export async function loadSession(): Promise<Stored | null> {
  const value = await SecureStore.getItemAsync(KEY);
  return value ? JSON.parse(value) : null;
}

export async function saveSession(portal: Portal, data: { accessToken: string; refreshToken: string }) {
  accessToken = data.accessToken;
  await SecureStore.setItemAsync(KEY, JSON.stringify({ portal, refreshToken: data.refreshToken }));
}

export async function clearSession() {
  accessToken = null;
  await SecureStore.deleteItemAsync(KEY);
}

const unauthorised = () => Object.assign(new Error('Session expired'), { response: { status: 401 } });

export const refreshSession = singleFlight(async () => {
  const stored = await loadSession();
  if (!stored) throw unauthorised();
  const res = await raw.post(`${authPath(stored.portal)}/refresh`, { refreshToken: stored.refreshToken });
  await saveSession(stored.portal, res.data);
  return { portal: stored.portal, data: res.data };
});

attachSessionRefresh(http, {
  refresh: refreshSession,
  onExpired: (error: any) => {
    // An unreachable server says nothing about the session, so it is kept.
    if (error?.response?.status === 401) clearSession().then(onExpired);
  },
});

export const isSessionAlive = () => checkSessionAlive(async () => {
  const stored = await loadSession();
  if (!stored) throw unauthorised();
  await raw.post(`${authPath(stored.portal)}/session`, { refreshToken: stored.refreshToken });
});

export async function endSession() {
  const stored = await loadSession();
  if (stored) {
    try {
      await raw.post(`${authPath(stored.portal)}/logout`, { refreshToken: stored.refreshToken });
    } catch {
      // Signing out of this phone must work offline too.
    }
  }
  await clearSession();
}

export const api = createApi(http);
