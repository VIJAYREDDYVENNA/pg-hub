/** Sign-in handling common to both apps. Where the tokens are kept is each app's own business. */

/** Runs `task` once however many callers ask while it is in flight. */
export function singleFlight(task) {
  let pending = null;
  return (...args) => {
    if (!pending) pending = task(...args).finally(() => { pending = null; });
    return pending;
  };
}

/** After a 401, refreshes the access token once and repeats the request. */
export function attachSessionRefresh(api, { refresh, onExpired }) {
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
          await refresh();
          return api(original);
        } catch (e) {
          onExpired(e);
        }
      }
      return Promise.reject(error);
    },
  );
}

/**
 * False only when the server says the session is over. An unreachable server (mid-restart) says nothing,
 * so the user stays put until it answers. A refusal is asked twice: the token may have just been rotated.
 */
export async function checkSessionAlive(ask, retryAfterMs = 1500) {
  for (let attempt = 0; attempt < 2; attempt += 1) {
    try {
      await ask();
      return true;
    } catch (error) {
      if (error?.response?.status !== 401) return true;
      if (attempt === 0) await new Promise((resolve) => { setTimeout(resolve, retryAfterMs); });
    }
  }
  return false;
}
