/**
 * Looks up an Indian PIN code to fill in city and state.
 *
 * Uses api.postalpincode.in, a free India Post mirror that needs no key and no registration. It is called
 * directly from the browser rather than through our backend, so a slow or missing third party can never
 * hold up saving a hostel: every failure resolves to null and the user simply types the city themselves.
 */

const ENDPOINT = 'https://api.postalpincode.in/pincode';
const TIMEOUT_MS = 6000;

/** Cached per session; PIN code to city/state mappings do not change while someone fills in a form. */
const cache = new Map();

export const isValidPincode = (pin) => /^[0-9]{6}$/.test(String(pin || '').trim());

/**
 * @returns {Promise<{city: string, state: string, district: string} | null>} null when the PIN code is
 *          unknown, malformed, or the service cannot be reached.
 */
export async function lookupPincode(pin) {
  const code = String(pin || '').trim();
  if (!isValidPincode(code)) return null;
  if (cache.has(code)) return cache.get(code);

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), TIMEOUT_MS);
  try {
    const res = await fetch(`${ENDPOINT}/${code}`, { signal: controller.signal });
    if (!res.ok) return null;
    const body = await res.json();
    const entry = Array.isArray(body) ? body[0] : null;
    if (!entry || entry.Status !== 'Success' || !entry.PostOffice?.length) {
      cache.set(code, null);
      return null;
    }
    // Every post office under one PIN code shares a district and state; the first is representative.
    const office = entry.PostOffice[0];
    const result = {
      city: office.District || office.Block || office.Name || '',
      state: office.State || '',
      district: office.District || '',
    };
    cache.set(code, result);
    return result;
  } catch {
    // Aborted, offline, blocked by an extension - all equally "just let them type it".
    return null;
  } finally {
    clearTimeout(timer);
  }
}
