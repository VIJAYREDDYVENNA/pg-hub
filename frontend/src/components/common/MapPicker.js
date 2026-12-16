import { useEffect, useRef, useState } from 'react';
import {
  loadGoogleMaps, mapsEnabled, addressFromPlace, DEFAULT_CENTER, DEFAULT_ZOOM, PIN_ZOOM,
} from '../../services/googleMaps';

const num = (v) => {
  if (v === null || v === undefined || v === '') return null;
  const n = Number(v);
  return Number.isFinite(n) ? n : null;
};

/**
 * Places a hostel on the map. Search for an address, click the map, or drag the pin; the chosen point is
 * reported back as { latitude, longitude } plus, when it came from a search result, the address fields that
 * Google knows about so the form can fill itself in.
 *
 * Degrades on purpose: with no API key configured (or if the SDK will not load) this renders plain latitude
 * and longitude inputs, so a hostel can always be saved with a location.
 *
 * @param readOnly show the pin without allowing it to move (the view screens)
 */
export default function MapPicker({
  latitude, longitude, onChange, readOnly = false, height = 340, className = '',
}) {
  const mapHost = useRef(null);
  const searchHost = useRef(null);
  const mapRef = useRef(null);
  const markerRef = useRef(null);
  // onChange is read through a ref so the map is built once rather than on every parent render.
  const changeRef = useRef(onChange);
  changeRef.current = onChange;

  const [status, setStatus] = useState(mapsEnabled() ? 'loading' : 'unavailable');
  const [error, setError] = useState(null);

  const lat = num(latitude);
  const lng = num(longitude);
  const hasPin = lat !== null && lng !== null;

  // ---- build the map once -------------------------------------------------
  useEffect(() => {
    if (!mapsEnabled()) return undefined;
    let alive = true;

    loadGoogleMaps().then((maps) => {
      if (!alive || !mapHost.current) return;

      const map = new maps.Map(mapHost.current, {
        center: hasPin ? { lat, lng } : DEFAULT_CENTER,
        zoom: hasPin ? PIN_ZOOM : DEFAULT_ZOOM,
        mapTypeControl: true,
        mapTypeControlOptions: { position: maps.ControlPosition.TOP_LEFT },
        streetViewControl: false,
        fullscreenControl: true,
      });
      mapRef.current = map;

      const marker = new maps.Marker({
        map,
        position: hasPin ? { lat, lng } : DEFAULT_CENTER,
        draggable: !readOnly,
        visible: hasPin,
      });
      markerRef.current = marker;

      const place = (position, extra) => {
        marker.setPosition(position);
        marker.setVisible(true);
        changeRef.current?.({
          latitude: Number(position.lat().toFixed(7)),
          longitude: Number(position.lng().toFixed(7)),
          ...extra,
        });
      };

      if (!readOnly) {
        map.addListener('click', (e) => place(e.latLng));
        marker.addListener('dragend', (e) => place(e.latLng));

        if (searchHost.current && maps.places) {
          const box = new maps.places.Autocomplete(searchHost.current, {
            fields: ['geometry', 'formatted_address', 'address_components'],
            componentRestrictions: { country: 'in' },
          });
          box.bindTo('bounds', map);
          box.addListener('place_changed', () => {
            const picked = box.getPlace();
            if (!picked?.geometry?.location) return;
            map.panTo(picked.geometry.location);
            map.setZoom(PIN_ZOOM);
            // Hand the address back too, so picking a place fills in city / state / PIN code.
            place(picked.geometry.location, { address: addressFromPlace(picked) });
          });
        }
      }

      setStatus('ready');
    }).catch((e) => {
      if (!alive) return;
      setError(e.message);
      setStatus('unavailable');
    });

    return () => { alive = false; };
    // Built once: later coordinate changes are pushed to the existing map by the effect below.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // ---- follow coordinate changes from the form ----------------------------
  useEffect(() => {
    const marker = markerRef.current;
    const map = mapRef.current;
    if (!marker || !map) return;
    if (!hasPin) {
      marker.setVisible(false);
      return;
    }
    const current = marker.getPosition();
    // Guard against the feedback loop of our own dragend handler re-centring the map under the user.
    if (current && Math.abs(current.lat() - lat) < 1e-7 && Math.abs(current.lng() - lng) < 1e-7) return;
    marker.setPosition({ lat, lng });
    marker.setVisible(true);
    map.panTo({ lat, lng });
  }, [lat, lng, hasPin]);

  const setManual = (field, value) => {
    const n = num(value);
    changeRef.current?.({
      latitude: field === 'latitude' ? n : lat,
      longitude: field === 'longitude' ? n : lng,
    });
  };

  if (status === 'unavailable') {
    return (
      <div className={className}>
        <div className="alert alert-light border py-2 small mb-2" role="status">
          {error || 'Map search is not configured, so enter the coordinates directly.'}
          {' '}You can copy them from Google Maps by right-clicking the location.
        </div>
        <div className="row g-2">
          <div className="col-6">
            <label className="form-label" htmlFor="map-lat">Latitude</label>
            <input id="map-lat" type="number" step="0.0000001" min="-90" max="90" className="form-control" disabled={readOnly}
              value={latitude ?? ''} onChange={(e) => setManual('latitude', e.target.value)} />
          </div>
          <div className="col-6">
            <label className="form-label" htmlFor="map-lng">Longitude</label>
            <input id="map-lng" type="number" step="0.0000001" min="-180" max="180" className="form-control" disabled={readOnly}
              value={longitude ?? ''} onChange={(e) => setManual('longitude', e.target.value)} />
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className={className}>
      {!readOnly && (
        <input ref={searchHost} type="text" className="form-control mb-2"
          placeholder="Search an address, or click / drag the pin on the map"
          aria-label="Search for the hostel address"
          // Enter would otherwise submit the surrounding form before a suggestion is chosen.
          onKeyDown={(e) => { if (e.key === 'Enter') e.preventDefault(); }} />
      )}
      <div ref={mapHost} style={{ height, width: '100%' }} className="rounded border bg-light"
        role="application" aria-label="Hostel location map" />
      {status === 'loading' && <div className="form-text">Loading map…</div>}
      {status === 'ready' && !readOnly && (
        <div className="form-text">
          {hasPin
            ? `Pin placed at ${lat.toFixed(5)}, ${lng.toFixed(5)}. Drag it to adjust.`
            : 'No location set yet. Search above or click the map to drop a pin.'}
        </div>
      )}
    </div>
  );
}
