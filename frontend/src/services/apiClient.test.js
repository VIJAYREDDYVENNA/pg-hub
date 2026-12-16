/**
 * The access token lives only in memory, so on a cold page load there is nothing to say which portal
 * the tab is in. apiClient decides from the URL before React mounts, because AuthProvider calls
 * refreshSession() immediately — pointing a resident at the staff refresh endpoint would sign them out
 * on every reload.
 */
jest.mock('axios', () => {
  const instance = {
    interceptors: { request: { use: jest.fn() }, response: { use: jest.fn() } },
    get: jest.fn(),
    post: jest.fn(),
  };
  return { __esModule: true, default: { create: jest.fn(() => instance), post: jest.fn() } };
});

/**
 * apiClient reads window.location at import time, so each case needs a fresh module registry — and
 * therefore a fresh axios mock, which is why the mock is fetched after the reset rather than once.
 */
const loadClient = (pathname) => {
  jest.resetModules();
  // jsdom's window.location cannot be replaced, so drive it the way a browser would.
  window.history.replaceState({}, '', pathname);
  /* eslint-disable global-require */
  const axios = require('axios').default;
  axios.post.mockResolvedValue({ data: { accessToken: 'a' } });
  const client = require('./apiClient');
  /* eslint-enable global-require */
  return { client, axios };
};

test('a cold load inside the resident app refreshes against the resident endpoint', async () => {
  const { client, axios } = loadClient('/resident/payments');
  expect(client.getAuthMode()).toBe('resident');
  await client.refreshSession();
  expect(axios.post).toHaveBeenCalledWith('/api/resident/auth/refresh', null, { withCredentials: true });
});

test('a cold load anywhere else refreshes against the staff endpoint', async () => {
  const { client, axios } = loadClient('/payments');
  expect(client.getAuthMode()).toBe('staff');
  await client.refreshSession();
  expect(axios.post).toHaveBeenCalledWith('/api/auth/refresh', null, { withCredentials: true });
});

test('signing in switches the mode, so the next refresh follows the portal just entered', async () => {
  const { client, axios } = loadClient('/login');
  client.setAuthMode('resident');
  await client.refreshSession();
  expect(axios.post).toHaveBeenCalledWith('/api/resident/auth/refresh', null, { withCredentials: true });
});

test('a signed-in resident opening "/" is restored through the resident endpoint', async () => {
  const { client, axios } = loadClient('/');
  axios.post.mockImplementation((url) => (url === '/api/auth/refresh'
    ? Promise.reject({ response: { status: 401 } })
    : Promise.resolve({ data: { accessToken: 'r' } })));
  await expect(client.restoreSession()).resolves.toEqual({ accessToken: 'r' });
  expect(client.getAuthMode()).toBe('resident');
});

test('with no session on either portal the original guess is kept', async () => {
  const { client, axios } = loadClient('/');
  axios.post.mockRejectedValue({ response: { status: 401 } });
  await expect(client.restoreSession()).rejects.toBeTruthy();
  expect(axios.post).toHaveBeenCalledTimes(2);
  expect(client.getAuthMode()).toBe('staff');
});

test('a session is over only when the server refuses it twice', async () => {
  const { client, axios } = loadClient('/payments');
  axios.get = jest.fn().mockRejectedValue({ response: { status: 401 } });
  await expect(client.isSessionAlive(0)).resolves.toBe(false);
  expect(axios.get).toHaveBeenCalledTimes(2);
});

test('an unreachable server, or one refusal from a rotating cookie, keeps the user signed in', async () => {
  const { client, axios } = loadClient('/payments');
  axios.get = jest.fn().mockRejectedValue(new Error('Network Error'));
  await expect(client.isSessionAlive(0)).resolves.toBe(true);
  axios.get = jest.fn().mockRejectedValueOnce({ response: { status: 401 } }).mockResolvedValue({ status: 204 });
  await expect(client.isSessionAlive(0)).resolves.toBe(true);
});
