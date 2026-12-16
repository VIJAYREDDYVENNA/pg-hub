import { useEffect, useState } from 'react';
import Modal from '../common/Modal';
import Icon from '../common/Icon';
import { roomApi } from '../../services/endpoints';
import { errorMessage } from '../../services/apiClient';
import { useToast } from '../../context/ToastContext';
import { ROOM_CONFIG_STATUS } from './StructureModals';
import { bedsForRoomType, roomTypeOptions, ROOM_TYPES, DEFAULT_ROOM_TYPE } from './roomTypes';

export const MAX_ROOMS_PER_BATCH = 50;
const MONEY = /^\d+(\.\d{1,2})?$/;

/**
 * Produces the room number after `value`, keeping any prefix and zero padding: 101 -> 102,
 * A-01 -> A-02, G7 -> G8. Returns '' when there is no trailing number to count on.
 */
export function nextRoomNumber(value) {
  const match = String(value || '').match(/^(.*?)(\d+)$/);
  if (!match) return '';
  const [, prefix, digits] = match;
  const next = String(parseInt(digits, 10) + 1);
  return prefix + (digits.length > next.length ? next.padStart(digits.length, '0') : next);
}

/** Builds `count` rooms numbered on from `start`, each carrying the batch defaults. */
export function buildRooms(count, start, defaults) {
  const rooms = [];
  let number = String(start || '').trim();
  for (let i = 0; i < count; i += 1) {
    rooms.push({ ...defaults, roomNumber: number });
    number = nextRoomNumber(number);
  }
  return rooms;
}

/**
 * Where the numbering should pick up for a floor that already has rooms: the one after the highest
 * existing number. Rooms are grouped by their prefix and the busiest group wins, so a floor numbered
 * 201..205 with a stray "Store" suggests 206, and A-01..A-09 suggests A-10 with its padding kept.
 *
 * With nothing to go on, the floor's own level sets the hundreds - level 2 starts at 201 - which is
 * how these buildings are numbered in practice.
 */
export function suggestStartNumber(existingRooms, floorLevel) {
  const byPrefix = new Map();
  (existingRooms || []).forEach((room) => {
    const raw = typeof room === 'string' ? room : room?.roomNumber;
    const match = String(raw || '').trim().match(/^(.*?)(\d+)$/);
    if (!match) return;
    const [, prefix, digits] = match;
    const entry = byPrefix.get(prefix) || { count: 0, highest: -1, example: null };
    entry.count += 1;
    const value = parseInt(digits, 10);
    if (value > entry.highest) { entry.highest = value; entry.example = prefix + digits; }
    byPrefix.set(prefix, entry);
  });

  let winner = null;
  byPrefix.forEach((entry) => {
    const better = !winner || entry.count > winner.count
      || (entry.count === winner.count && entry.highest > winner.highest);
    if (better) winner = entry;
  });
  if (winner) return nextRoomNumber(winner.example);

  const level = parseInt(floorLevel, 10);
  return Number.isFinite(level) && level >= 1 ? `${level}01` : '101';
}

/**
 * Expands the sharing-wise plan into individual rooms. Numbering runs straight through the groups in
 * order - four doubles then two triples from 201 gives 201..204 and 205..206 - and each room carries
 * its own group's type, size and pricing, so the review step has nothing left to retype.
 */
export function buildRoomsFromGroups(groups, start) {
  const rooms = [];
  let number = String(start || '').trim();
  (groups || []).forEach((group) => {
    const count = parseInt(group.count, 10);
    if (!Number.isFinite(count) || count < 1) return;
    const made = buildRooms(count, number, {
      roomType: group.roomType,
      totalBeds: group.totalBeds,
      monthlyRentPerBed: String(group.monthlyRentPerBed ?? '').trim(),
      securityDeposit: String(group.securityDeposit ?? '').trim(),
    });
    rooms.push(...made);
    number = nextRoomNumber(made[made.length - 1].roomNumber);
  });
  return rooms;
}

/** 12000.00 -> '12000', so a price read back from the server is not retyped with its trailing zeros. */
function moneyText(value) {
  if (value === null || value === undefined || value === '') return '';
  const n = Number(value);
  return Number.isFinite(n) ? String(n) : String(value);
}

/**
 * What a set of rooms already charges: the newest room of each sharing type gives that type's rent,
 * deposit and size, and the type with the most rooms is the one a new batch most likely continues.
 * A floor of eight doubles at 12,000 therefore opens the dialog already filled in, instead of asking
 * for a price the hostel has clearly already settled on.
 */
export function pricingFromRooms(existingRooms) {
  const byType = {};
  let commonType = null;
  (existingRooms || []).forEach((room) => {
    const roomType = String(room?.roomType || '').trim();
    if (!roomType) return;
    const key = roomType.toLowerCase();
    // Later rooms win: the structure list is in floor order, so this lands on the newest wing.
    byType[key] = {
      roomType,
      totalBeds: room.totalBeds,
      monthlyRentPerBed: moneyText(room.monthlyRentPerBed),
      securityDeposit: moneyText(room.securityDeposit),
      count: (byType[key]?.count || 0) + 1,
    };
    if (!commonType || byType[key].count > byType[commonType.toLowerCase()].count) commonType = roomType;
  });
  return { byType, commonType };
}

/**
 * Prices a new batch from the floor first and from the rest of the hostel second. A brand new 3rd
 * floor has nothing of its own to copy, but the doubles on the 1st and 2nd floors are almost always
 * the price it wants, so picking a sharing type can fill the rent and deposit instead of leaving the
 * owner to retype what the hostel has clearly already settled on. Where both know a type the floor's
 * own rooms win, since a wing is sometimes priced apart from the rest of the building.
 */
export function mergePricing(floorBook, hostelBook) {
  return {
    byType: { ...(hostelBook?.byType || {}), ...(floorBook?.byType || {}) },
    commonType: floorBook?.commonType || hostelBook?.commonType || null,
    fromFloor: !!floorBook?.commonType,
  };
}

/** Rows need a stable key of their own: two rows can hold the same room type. */
let nextGroupKey = 1;

function makeGroup(seed = {}) {
  const roomType = seed.roomType || DEFAULT_ROOM_TYPE;
  nextGroupKey += 1;
  return {
    key: nextGroupKey,
    roomType,
    totalBeds: bedsForRoomType(roomType) || seed.totalBeds || 1,
    count: seed.count ?? 4,
    monthlyRentPerBed: seed.monthlyRentPerBed ?? '',
    securityDeposit: seed.securityDeposit ?? '',
  };
}

/** A row for `roomType`, priced from the floor when it already has rooms of that type. */
function seedGroup(book, roomType, fallback = {}) {
  const known = book?.byType?.[String(roomType || '').toLowerCase()];
  return makeGroup({
    roomType: roomType || DEFAULT_ROOM_TYPE,
    totalBeds: known?.totalBeds,
    monthlyRentPerBed: known?.monthlyRentPerBed || fallback.monthlyRentPerBed,
    securityDeposit: known?.securityDeposit || fallback.securityDeposit,
  });
}

/** The first standard type not already on the plan, so a new row is rarely a duplicate. */
function unusedRoomType(groups) {
  const used = new Set(groups.map((g) => String(g.roomType).toLowerCase()));
  const free = ROOM_TYPES.find((t) => t.beds && !used.has(t.value.toLowerCase()));
  return free ? free.value : DEFAULT_ROOM_TYPE;
}

/**
 * Lays out a whole floor in one dialog: describe it sharing by sharing - four doubles, two triples,
 * each with its own rent - then correct the generated grid and save the lot together. The backend
 * creates them in a single transaction, so a clash on the last room leaves none of them behind.
 */
export default function BulkRoomsModal({
  show, floorId, floorName, existingRooms, hostelRooms, floorLevel, onClose, onSaved,
}) {
  const { notify } = useToast();
  const [step, setStep] = useState('plan');
  const [start, setStart] = useState('101');
  const [priceBook, setPriceBook] = useState({ byType: {}, commonType: null });
  const [groups, setGroups] = useState([makeGroup()]);
  const [groupErrors, setGroupErrors] = useState({});
  const [shared, setShared] = useState({ amenities: '', status: 'AVAILABLE' });
  const [rooms, setRooms] = useState([]);
  const [errors, setErrors] = useState({});
  const [formError, setFormError] = useState(null);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (!show) return;
    const book = mergePricing(pricingFromRooms(existingRooms), pricingFromRooms(hostelRooms));
    setStep('plan');
    setStart(suggestStartNumber(existingRooms, floorLevel));
    setPriceBook(book);
    setGroups([seedGroup(book, book.commonType || DEFAULT_ROOM_TYPE)]);
    setGroupErrors({});
    setShared({ amenities: '', status: 'AVAILABLE' });
    setRooms([]);
    setErrors({});
    setFormError(null);
    setBusy(false);
    // The floor's rooms are a snapshot taken when the dialog opens; re-reading them mid-edit would
    // only fight the user's own typing in the start-number box.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [show]);

  const setSharedField = (field, value) => setShared((s) => ({ ...s, [field]: value }));

  const setGroupField = (index, field, value) => setGroups((list) => list.map((group, i) => {
    if (i !== index) return group;
    const next = { ...group, [field]: value };
    // Picking a type suggests its bed count, exactly as the single-room form does, and its price
    // when the floor already has rooms of that type.
    if (field === 'roomType') {
      const known = priceBook.byType[String(value).toLowerCase()];
      const beds = bedsForRoomType(value) || known?.totalBeds;
      if (beds) next.totalBeds = beds;
      if (known?.monthlyRentPerBed) next.monthlyRentPerBed = known.monthlyRentPerBed;
      if (known?.securityDeposit) next.securityDeposit = known.securityDeposit;
    }
    return next;
  }));

  const addGroup = () => setGroups((list) => {
    const last = list[list.length - 1] || {};
    // A type the floor already prices starts from that price; otherwise the row above is the best
    // guess, since the second sharing type is usually a small step from the first.
    return [...list, seedGroup(priceBook, unusedRoomType(list), {
      monthlyRentPerBed: last.monthlyRentPerBed,
      securityDeposit: last.securityDeposit,
    })];
  });

  const removeGroup = (index) => setGroups((list) => list.filter((_, i) => i !== index));

  const plannedRooms = groups.reduce((sum, g) => sum + (parseInt(g.count, 10) || 0), 0);
  const plannedBeds = groups.reduce(
    (sum, g) => sum + (parseInt(g.count, 10) || 0) * (parseInt(g.totalBeds, 10) || 0), 0,
  );

  const validatePlan = () => {
    const found = {};
    groups.forEach((group, i) => {
      const count = parseInt(group.count, 10);
      const beds = parseInt(group.totalBeds, 10);
      if (!String(group.roomType).trim()) found[i] = 'Choose a room type';
      else if (!Number.isFinite(count) || count < 1) found[i] = 'How many rooms of this type?';
      else if (!Number.isFinite(beds) || beds < 1 || beds > 30) found[i] = 'Beds must be 1-30';
      else if (!MONEY.test(String(group.monthlyRentPerBed).trim())) found[i] = 'Enter the rent per bed, like 5000';
      else if (!MONEY.test(String(group.securityDeposit).trim())) found[i] = 'Enter the deposit, or 0';
    });
    setGroupErrors(found);
    return Object.keys(found).length === 0;
  };

  const generate = () => {
    if (!String(start).trim()) { setFormError('Enter the first room number.'); return; }
    if (!validatePlan()) { setFormError('Please correct the highlighted rows.'); return; }
    if (plannedRooms < 1) { setFormError('Add at least one room.'); return; }
    if (plannedRooms > MAX_ROOMS_PER_BATCH) {
      setFormError(`That is ${plannedRooms} rooms. At most ${MAX_ROOMS_PER_BATCH} can be added at once.`);
      return;
    }
    setFormError(null);
    setRooms(buildRoomsFromGroups(groups, start));
    setStep('rooms');
  };

  const setRoomField = (index, field, value) => setRooms((list) => list.map((room, i) => {
    if (i !== index) return room;
    const next = { ...room, [field]: value };
    if (field === 'roomType') {
      const beds = bedsForRoomType(value);
      if (beds) next.totalBeds = beds;
    }
    return next;
  }));

  const removeRoom = (index) => setRooms((list) => list.filter((_, i) => i !== index));

  const validate = () => {
    const found = {};
    const seen = new Map();
    rooms.forEach((room, i) => {
      const number = String(room.roomNumber || '').trim();
      if (!number) found[i] = 'Enter a room number';
      else if (number.length > 20) found[i] = 'Max 20 characters';
      else if (seen.has(number.toLowerCase())) found[i] = `Same as room ${seen.get(number.toLowerCase()) + 1}`;
      else seen.set(number.toLowerCase(), i);

      const beds = parseInt(room.totalBeds, 10);
      if (!found[i] && (!Number.isFinite(beds) || beds < 1 || beds > 30)) found[i] = 'Beds must be 1-30';
      if (!found[i] && !MONEY.test(String(room.monthlyRentPerBed).trim())) found[i] = 'Enter a valid rent';
      if (!found[i] && !MONEY.test(String(room.securityDeposit).trim())) found[i] = 'Enter a valid deposit';
    });
    setErrors(found);
    return Object.keys(found).length === 0;
  };

  const save = async () => {
    if (!rooms.length) { setFormError('Add at least one room.'); return; }
    if (!validate()) { setFormError('Please correct the highlighted rooms.'); return; }
    setFormError(null);
    setBusy(true);
    try {
      const created = await roomApi.createBulk({
        floorId: Number(floorId),
        rooms: rooms.map((room) => ({
          roomNumber: String(room.roomNumber).trim(),
          roomType: String(room.roomType).trim(),
          totalBeds: parseInt(room.totalBeds, 10),
          monthlyRentPerBed: String(room.monthlyRentPerBed).trim(),
          securityDeposit: String(room.securityDeposit).trim(),
          amenities: String(shared.amenities).trim() || null,
          status: shared.status,
        })),
      });
      const beds = rooms.reduce((sum, r) => sum + parseInt(r.totalBeds, 10), 0);
      notify(`${rooms.length} rooms added with ${beds} beds.`);
      onSaved?.(created);
    } catch (e) {
      const msg = errorMessage(e);
      setFormError(msg);
      if (e?.response?.status === 409) notify(msg, 'danger');
    } finally {
      setBusy(false);
    }
  };

  const totalBeds = rooms.reduce((sum, r) => sum + (parseInt(r.totalBeds, 10) || 0), 0);
  const title = `Add rooms${floorName ? ` to ${floorName}` : ''}`;
  const planning = step === 'plan';

  const footer = planning ? (
    <>
      <button type="button" className="btn btn-light" onClick={onClose}>Cancel</button>
      <button type="button" className="btn btn-primary" onClick={generate}>Continue</button>
    </>
  ) : (
    <>
      <button type="button" className="btn btn-light" onClick={() => setStep('plan')} disabled={busy}>Back</button>
      <button type="button" className="btn btn-primary" onClick={save} disabled={busy}>
        {busy && <span className="spinner-border spinner-border-sm me-2" />}
        Add {rooms.length} {rooms.length === 1 ? 'room' : 'rooms'}
      </button>
    </>
  );

  return (
    <Modal show={show} title={title} onClose={onClose} size={planning ? 'lg' : 'xl'} footer={footer}>
      {formError && <div className="alert alert-danger py-2" role="alert">{formError}</div>}

      {planning ? (
        <>
          <p className="text-muted small">
            Set up the whole floor at once. Add a row for each sharing type with its own rent, and the
            rooms are numbered straight through. You can still adjust any single room on the next step.
          </p>

          <div className="row g-0 gx-sm-3">
            <div className="col-sm-6 mb-3">
              <label className="form-label" htmlFor="bulk-start">First room number <span className="text-danger">*</span></label>
              <input id="bulk-start" className="form-control" value={start} placeholder="e.g. 201"
                onChange={(e) => setStart(e.target.value)} />
              <div className="form-text">The rest count up from here (201, 202, 203…).</div>
            </div>
          </div>

          <div className="d-flex flex-wrap justify-content-between align-items-center mb-2 gap-2">
            <span className="fw-semibold">
              Rooms by sharing type
              {priceBook.commonType && (
                <span className="text-muted small fw-normal ms-2">
                  {priceBook.fromFloor
                    ? 'Priced from the rooms already on this floor.'
                    : 'Priced from rooms of the same sharing type elsewhere in this hostel.'}
                </span>
              )}
            </span>
            <span className="badge bg-light text-dark border" aria-label="Planned total">
              {plannedRooms} {plannedRooms === 1 ? 'room' : 'rooms'} · {plannedBeds} beds
            </span>
          </div>

          {groups.map((group, i) => (
            <div key={group.key}
              className={`border rounded p-2 mb-2 ${groupErrors[i] ? 'border-danger' : ''}`}>
              <div className="row g-2 align-items-end">
                <div className="col-12 col-lg-4">
                  <label className="form-label small mb-1" htmlFor={`bulk-type-${group.key}`}>
                    Room type <span className="text-danger">*</span>
                  </label>
                  <select id={`bulk-type-${group.key}`} className="form-select form-select-sm"
                    value={group.roomType} onChange={(e) => setGroupField(i, 'roomType', e.target.value)}>
                    {roomTypeOptions(group.roomType).map((o) => (
                      <option key={o.value} value={o.value}>{o.label}</option>
                    ))}
                  </select>
                </div>
                <div className="col-4 col-lg-2">
                  <label className="form-label small mb-1" htmlFor={`bulk-count-${group.key}`}>
                    Rooms <span className="text-danger">*</span>
                  </label>
                  <input id={`bulk-count-${group.key}`} type="number" min={1} max={MAX_ROOMS_PER_BATCH}
                    inputMode="numeric" className="form-control form-control-sm" value={group.count}
                    onChange={(e) => setGroupField(i, 'count', e.target.value)} />
                </div>
                <div className="col-4 col-lg-2">
                  <label className="form-label small mb-1" htmlFor={`bulk-beds-${group.key}`}>
                    Beds each <span className="text-danger">*</span>
                  </label>
                  <input id={`bulk-beds-${group.key}`} type="number" min={1} max={30} inputMode="numeric"
                    className="form-control form-control-sm" value={group.totalBeds}
                    onChange={(e) => setGroupField(i, 'totalBeds', e.target.value)} />
                </div>
                <div className="col-4 col-lg-2">
                  <label className="form-label small mb-1" htmlFor={`bulk-rent-${group.key}`}>
                    Rent / bed (₹) <span className="text-danger">*</span>
                  </label>
                  <input id={`bulk-rent-${group.key}`} inputMode="decimal"
                    className="form-control form-control-sm" value={group.monthlyRentPerBed}
                    onChange={(e) => setGroupField(i, 'monthlyRentPerBed', e.target.value)} />
                </div>
                <div className="col-8 col-lg-2">
                  <label className="form-label small mb-1" htmlFor={`bulk-deposit-${group.key}`}>
                    Deposit (₹) <span className="text-danger">*</span>
                  </label>
                  <div className="d-flex gap-1">
                    <input id={`bulk-deposit-${group.key}`} inputMode="decimal"
                      className="form-control form-control-sm" value={group.securityDeposit}
                      onChange={(e) => setGroupField(i, 'securityDeposit', e.target.value)} />
                    {groups.length > 1 && (
                      <button type="button" className="btn btn-sm btn-link text-danger px-1"
                        aria-label={`Remove sharing type ${i + 1}`} onClick={() => removeGroup(i)}>
                        <Icon className="bi bi-x-lg" />
                      </button>
                    )}
                  </div>
                </div>
              </div>
              {groupErrors[i] && <div className="text-danger small mt-1">{groupErrors[i]}</div>}
            </div>
          ))}

          <button type="button" className="btn btn-sm btn-outline-primary mb-3" onClick={addGroup}>
            <Icon className="bi bi-plus-lg me-1" />Add another sharing type
          </button>

          <div className="row g-0 gx-sm-3">
            <div className="col-sm-8 mb-3">
              <label className="form-label" htmlFor="bulk-amenities">Amenities</label>
              <input id="bulk-amenities" className="form-control" value={shared.amenities}
                placeholder="e.g. Attached bath, AC, Balcony"
                onChange={(e) => setSharedField('amenities', e.target.value)} />
            </div>
            <div className="col-sm-4 mb-3">
              <label className="form-label" htmlFor="bulk-status">Status</label>
              <select id="bulk-status" className="form-select" value={shared.status}
                onChange={(e) => setSharedField('status', e.target.value)}>
                {ROOM_CONFIG_STATUS.map((o) => <option key={o.value} value={o.value}>{o.label}</option>)}
              </select>
            </div>
          </div>
        </>
      ) : (
        <>
          <div className="d-flex flex-wrap justify-content-between align-items-center mb-2 gap-2">
            <span className="text-muted small">
              Check the numbers and sizes, then add them all. Beds are labelled A, B, C… in each room.
            </span>
            <span className="badge bg-light text-dark border">{rooms.length} rooms · {totalBeds} beds</span>
          </div>
          <div className="row g-2">
            {rooms.map((room, i) => (
              // eslint-disable-next-line react/no-array-index-key
              <div className="col-12 col-sm-6 col-lg-4 col-xl-3" key={i}>
                <div className={`border rounded p-2 h-100 ${errors[i] ? 'border-danger' : ''}`}>
                  <div className="d-flex justify-content-between align-items-center mb-1">
                    <span className="text-muted small">Room {i + 1}</span>
                    <button type="button" className="btn btn-sm btn-link text-danger p-0" aria-label={`Remove room ${i + 1}`}
                      onClick={() => removeRoom(i)}><Icon className="bi bi-x-lg" /></button>
                  </div>
                  <input className="form-control form-control-sm mb-1" aria-label={`Room ${i + 1} number`}
                    placeholder="Number" value={room.roomNumber}
                    onChange={(e) => setRoomField(i, 'roomNumber', e.target.value)} />
                  <select className="form-select form-select-sm mb-1" aria-label={`Room ${i + 1} type`}
                    value={room.roomType} onChange={(e) => setRoomField(i, 'roomType', e.target.value)}>
                    {roomTypeOptions(room.roomType).map((o) => <option key={o.value} value={o.value}>{o.label}</option>)}
                  </select>
                  <div className="row g-1 text-muted" style={{ fontSize: '.7rem' }} aria-hidden="true">
                    <div className="col-4">Beds</div>
                    <div className="col-4">Rent</div>
                    <div className="col-4">Deposit</div>
                  </div>
                  <div className="row g-1">
                    <div className="col-4">
                      <input type="number" min={1} max={30} className="form-control form-control-sm"
                        aria-label={`Room ${i + 1} beds`} value={room.totalBeds}
                        onChange={(e) => setRoomField(i, 'totalBeds', e.target.value)} />
                    </div>
                    <div className="col-4">
                      <input inputMode="decimal" className="form-control form-control-sm"
                        aria-label={`Room ${i + 1} rent per bed`} value={room.monthlyRentPerBed}
                        onChange={(e) => setRoomField(i, 'monthlyRentPerBed', e.target.value)} />
                    </div>
                    <div className="col-4">
                      <input inputMode="decimal" className="form-control form-control-sm"
                        aria-label={`Room ${i + 1} security deposit`} value={room.securityDeposit}
                        onChange={(e) => setRoomField(i, 'securityDeposit', e.target.value)} />
                    </div>
                  </div>
                  {errors[i] && <div className="text-danger small mt-1">{errors[i]}</div>}
                </div>
              </div>
            ))}
          </div>
          {!rooms.length && <p className="text-muted">Every room was removed. Go back to start again.</p>}
        </>
      )}
    </Modal>
  );
}
