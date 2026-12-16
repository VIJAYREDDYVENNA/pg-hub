import { useEffect, useRef, useState } from 'react';
import L from 'leaflet';
import 'leaflet/dist/leaflet.css';

const DEFAULT_CENTER = [20.5937, 78.9629]; // India
const DEFAULT_ZOOM = 5;
const PIN_ZOOM = 16;

// Drawn with CSS: Leaflet's own marker pictures do not survive bundling.
const pinIcon = () => L.divIcon({
  className: '',
  iconSize: [24, 24],
  iconAnchor: [12, 24],
  html: '<span style="display:block;width:24px;height:24px;border-radius:50% 50% 50% 0;transform:rotate(-45deg);'
    + 'background:#ff5a0a;border:3px solid #fff;box-shadow:0 1px 5px rgba(0,0,0,.4)"></span>',
});

const round = (n) => Number(n.toFixed(7));

/**
 * The map used when no Google Maps key is configured: OpenStreetMap, which needs no key. Search for a place,
 * click the map, drag the pin, or use the device's own location.
 */
export default function OsmMap({ latitude, longitude, onChange, readOnly = false, height = 340 }) {
  const host = useRef(null);
  const map = useRef(null);
  const marker = useRef(null);
  const changeRef = useRef(onChange);
  changeRef.current = onChange;

  const [query, setQuery] = useState('');
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState(null);
  const hasPin = latitude !== null && longitude !== null;

  const choose = (lat, lng) => {
    setMessage(null);
    changeRef.current?.({ latitude: round(lat), longitude: round(lng) });
  };

  useEffect(() => {
    const m = L.map(host.current, { scrollWheelZoom: false })
      .setView(hasPin ? [latitude, longitude] : DEFAULT_CENTER, hasPin ? PIN_ZOOM : DEFAULT_ZOOM);
    L.tileLayer('https://tile.openstreetmap.org/{z}/{x}/{y}.png', {
      maxZoom: 19,
      attribution: '&copy; OpenStreetMap contributors',
    }).addTo(m);
    if (!readOnly) m.on('click', (e) => choose(e.latlng.lat, e.latlng.lng));
    map.current = m;
    // Inside a dialog the box gets its size after the map is built.
    const timer = setTimeout(() => m.invalidateSize(), 350);
    return () => {
      clearTimeout(timer);
      m.remove();
      map.current = null;
      marker.current = null;
    };
    // Built once; the effect below follows later changes.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    const m = map.current;
    if (!m) return;
    if (!hasPin) {
      marker.current?.remove();
      marker.current = null;
      return;
    }
    const at = [latitude, longitude];
    if (!marker.current) {
      marker.current = L.marker(at, { icon: pinIcon(), draggable: !readOnly }).addTo(m);
      marker.current.on('dragend', () => {
        const p = marker.current.getLatLng();
        choose(p.lat, p.lng);
      });
    } else {
      marker.current.setLatLng(at);
    }
    m.setView(at, Math.max(m.getZoom(), PIN_ZOOM));
  }, [latitude, longitude, hasPin, readOnly]);

  const search = async () => {
    if (!query.trim()) return;
    setBusy(true);
    setMessage(null);
    try {
      const url = 'https://nominatim.openstreetmap.org/search?format=jsonv2&limit=1&countrycodes=in&q='
        + encodeURIComponent(query.trim());
      const found = await (await fetch(url)).json();
      if (found[0]) choose(Number(found[0].lat), Number(found[0].lon));
      else setMessage('No place found. Try the area and city, or click on the map.');
    } catch {
      setMessage('Search is not available right now. Click on the map instead.');
    } finally {
      setBusy(false);
    }
  };

  const locate = () => {
    if (!navigator.geolocation) {
      setMessage('This browser cannot share its location.');
      return;
    }
    navigator.geolocation.getCurrentPosition(
      (p) => choose(p.coords.latitude, p.coords.longitude),
      () => setMessage('Location was not shared. Search or click on the map instead.'),
    );
  };

  return (
    <>
      {!readOnly && (
        <div className="d-flex flex-wrap gap-2 mb-2">
          <input type="text" className="form-control" style={{ flex: '1 1 200px', width: 'auto' }}
            placeholder="Search an area or address" aria-label="Search for the hostel address"
            value={query} onChange={(e) => setQuery(e.target.value)}
            // Enter searches rather than submitting the surrounding form.
            onKeyDown={(e) => { if (e.key === 'Enter') { e.preventDefault(); search(); } }} />
          <button type="button" className="btn btn-outline-primary" onClick={search} disabled={busy}>
            {busy ? 'Searching…' : 'Search'}
          </button>
          <button type="button" className="btn btn-outline-secondary" onClick={locate}>Use my current location</button>
        </div>
      )}
      <div ref={host} style={{ height, width: '100%', zIndex: 0 }} className="rounded border position-relative"
        role="application" aria-label="Hostel location map" />
      {message && <div className="form-text text-danger" role="alert">{message}</div>}
      <div className="form-text">
        {hasPin && `Pin at ${latitude.toFixed(5)}, ${longitude.toFixed(5)}.${readOnly ? '' : ' Drag it to adjust.'}`}
        {!hasPin && (readOnly ? 'No location set yet.' : 'Search above or click the map to drop a pin.')}
      </div>
    </>
  );
}
