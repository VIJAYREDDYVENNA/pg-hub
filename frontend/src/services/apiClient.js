import axios from 'axios';

/**
 * Central API client. The short-lived access token is kept in memory only (never in localStorage);
 * the refresh token lives in an HttpOnly cookie managed by the backend. A 401 triggers one refresh attempt.
 */
let accessToken = null;
let refreshPromise = null;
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

/**
 * False only when the server says the session is over. An unreachable server (mid-restart) says nothing,
 * so the user stays put until it answers. A refusal is asked twice: another tab may have just rotated the cookie.
 */
export async function isSessionAlive(retryAfterMs = 1500) {
  for (let attempt = 0; attempt < 2; attempt += 1) {
    try {
      await askSession();
      return true;
    } catch (error) {
      if (error?.response?.status !== 401) return true;
      if (attempt === 0) await new Promise((resolve) => { setTimeout(resolve, retryAfterMs); });
    }
  }
  return false;
}

export function refreshSession() {
  if (!refreshPromise) {
    const url = isResidentMode() ? '/api/resident/auth/refresh' : '/api/auth/refresh';
    refreshPromise = axios
      .post(url, null, { withCredentials: true })
      .then((res) => { accessToken = res.data.accessToken; return res.data; })
      .finally(() => { refreshPromise = null; });
  }
  return refreshPromise;
}

api.interceptors.response.use(
  (res) => res,
  async (error) => {
    const original = error.config;
    const status = error.response?.status;
    // A failed refresh must not trigger another refresh, on either portal.
    const isAuthCall = original?.url?.startsWith('/auth/') || original?.url?.startsWith('/resident/auth/');
    if (status === 401 && original && !original._retried && !isAuthCall) {
      original._retried = true;
      try {
        await refreshSession();
        return api(original);
      } catch (e) {
        accessToken = null;
        onSessionExpired();
      }
    }
    return Promise.reject(error);
  }
);

/** Extracts a friendly message (and field errors) from an API error. */
export function errorMessage(error, fallback = 'Something went wrong. Please try again.') {
  if (!error) return fallback;
  if (error.friendly) return error.message;
  if (error.response?.data?.message) return error.response.data.message;
  if (error.code === 'ECONNABORTED') return 'The server took too long to respond.';
  if (!error.response) return 'Cannot reach the server. Check your connection or that the backend is running.';
  return fallback;
}

export function fieldErrors(error) {
  return error?.response?.data?.fieldErrors || {};
}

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
