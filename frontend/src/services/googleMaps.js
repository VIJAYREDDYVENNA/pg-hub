/**
 * Lazily loads the Google Maps JavaScript SDK, the same way the Razorpay checkout script is loaded in
 * PayPanel: nothing is fetched until a screen actually shows a map, and the script tag is only ever added
 * once however many maps are mounted.
 */

export const MAPS_KEY = process.env.REACT_APP_GOOGLE_MAPS_KEY || '';

/** False when no key is configured, in which case callers fall back to manual latitude/longitude entry. */
export const mapsEnabled = () => MAPS_KEY.length > 0;

const SCRIPT_ID = 'google-maps-sdk';
let loader = null;

export function loadGoogleMaps() {
  if (window.google?.maps?.places) return Promise.resolve(window.google.maps);
  if (loader) return loader;
  if (!mapsEnabled()) {
    return Promise.reject(new Error('Google Maps is not configured'));
  }
  loader = new Promise((resolve, reject) => {
    const existing = document.getElementById(SCRIPT_ID);
    const onLoad = () => (window.google?.maps
      ? resolve(window.google.maps)
      : reject(new Error('Google Maps loaded but is unavailable')));
    if (existing) {
      existing.addEventListener('load', onLoad);
      existing.addEventListener('error', () => reject(new Error('Could not load Google Maps')));
      return;
    }
    const script = document.createElement('script');
    script.id = SCRIPT_ID;
    script.async = true;
    script.defer = true;
    script.src = `https://maps.googleapis.com/maps/api/js?key=${encodeURIComponent(MAPS_KEY)}&libraries=places`;
    script.onload = onLoad;
    script.onerror = () => {
      // Let a later attempt retry rather than caching the failure for the life of the page.
      loader = null;
      script.remove();
      reject(new Error('Could not load Google Maps. Check the API key and your connection.'));
    };
    document.head.appendChild(script);
  });
  return loader;
}

/** Centre of India, used when a hostel has no pin and no address to geocode yet. */
export const DEFAULT_CENTER = { lat: 20.5937, lng: 78.9629 };
export const DEFAULT_ZOOM = 5;
/** Zoom used once there is an actual pin to show. */
export const PIN_ZOOM = 16;

/**
 * Pulls the fields this app cares about out of a Places result, so picking somewhere on the map can fill
 * in the address boxes too. Any component may be missing; callers keep whatever the user already typed.
 */
export function addressFromPlace(place) {
  const parts = place?.address_components || [];
  const find = (type) => parts.find((c) => c.types.includes(type));
  return {
    city: find('locality')?.long_name
      || find('administrative_area_level_3')?.long_name
      || find('administrative_area_level_2')?.long_name
      || '',
    state: find('administrative_area_level_1')?.long_name || '',
    pinCode: find('postal_code')?.long_name || '',
    address: place?.formatted_address || '',
  };
}
