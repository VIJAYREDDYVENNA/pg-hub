import axios from 'axios';
import { errorMessage, fieldErrors } from '@hostelhub/shared/api/errors';
import { attachSessionRefresh, checkSessionAlive, singleFlight } from '@hostelhub/shared/api/session';

/**
 * Central API client. The short-lived access token is kept in memory only (never in localStorage);
 * the refresh token lives in an HttpOnly cookie managed by the backend. A 401 triggers one refresh attempt.
 */
let accessToken = null;
let onSessionExpired = () => {};

/**
 * Which portal this tab is in: 'staff' (owners, managers, super admins) or 'resident'. The two have
 * separate refresh endpoints and separate cookies, and the access token only lives in memory, so on a
 * cold load there is nothing to tell them apart — hence the initial guess from the URL below, made
 * before React mounts and AuthProvider calls refreshSession().
 */
let authMode = typeof window !== 'undefined' && window.location.pathname.startsWith('/resident')
  ? 'resident'
  : 'staff';

export const setAuthMode = (mode) => { authMode = mode; };
export const getAuthMode = () => authMode;
export const isResidentMode = () => authMode === 'resident';

export const setAccessToken = (token) => { accessToken = token; };
export const getAccessToken = () => accessToken;
export const setSessionExpiredHandler = (fn) => { onSessionExpired = fn; };

const api = axios.create({ baseURL: '/api', withCredentials: true, timeout: 30000 });

api.interceptors.request.use((config) => {
  if (accessToken) config.headers.Authorization = `Bearer ${accessToken}`;
  return config;
});

/**
 * Restores a session on page load. The URL is only a guess at the portal (a resident opening "/" or the
 * installed app looks like staff), so if that refresh cookie is refused the other portal's is tried.
 */
export async function restoreSession() {
  const guess = authMode;
  try {
    return await refreshSession();
  } catch (error) {
    if (!error?.response) throw error;
    authMode = guess === 'resident' ? 'staff' : 'resident';
    try {
      return await refreshSession();
    } catch (otherError) {
      authMode = guess;
      throw otherError;
    }
  }
}

const askSession = () => axios.get(isResidentMode() ? '/api/resident/auth/session' : '/api/auth/session', { withCredentials: true });

/** False only when the server says the session is over; see checkSessionAlive. */
export function isSessionAlive(retryAfterMs) {
  return checkSessionAlive(askSession, retryAfterMs);
}

export const refreshSession = singleFlight(() => {
  const url = isResidentMode() ? '/api/resident/auth/refresh' : '/api/auth/refresh';
  return axios
    .post(url, null, { withCredentials: true })
    .then((res) => { accessToken = res.data.accessToken; return res.data; });
});

attachSessionRefresh(api, {
  refresh: refreshSession,
  onExpired: () => {
    accessToken = null;
    onSessionExpired();
  },
});

export { errorMessage, fieldErrors };

/** Downloads a binary/CSV endpoint using the authenticated client. */
export async function downloadFile(url, params, filename) {
  const res = await api.get(url, { params, responseType: 'blob' });
  const blobUrl = URL.createObjectURL(res.data);
  const a = document.createElement('a');
  a.href = blobUrl;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(blobUrl), 1000);
}

/** Opens an authenticated file (PDF, image) in a new tab. */
export async function openFile(url) {
  const win = window.open('', '_blank');
  const res = await api.get(url, { responseType: 'blob' });
  const blobUrl = URL.createObjectURL(res.data);
  if (win) win.location.href = blobUrl; else window.location.href = blobUrl;
}

export default api;
