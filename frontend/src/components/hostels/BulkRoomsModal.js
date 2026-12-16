import { useEffect, useState } from 'react';
import Modal from '../common/Modal';
import { roomApi } from '../../services/endpoints';
import { errorMessage } from '../../services/apiClient';
import { useToast } from '../../context/ToastContext';
import { bedsForRoomType, roomTypeOptions, DEFAULT_ROOM_TYPE } from './roomTypes';

export const MAX_ROOMS_PER_BATCH = 50;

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

/** 12000.00 -> '12000', so a price read back from the server is not retyped with its trailing zeros. */
function moneyText(value) {
  if (value === null || value === undefined || value === '') return '';
  const n = Number(value);
  return Number.isFinite(n) ? String(n) : String(value);
}

/**
 * What the floor already charges, read off the rooms on it: the newest room of each sharing type
 * gives that type's rent, deposit and size, and the type with the most rooms is the one a new batch
 * most likely continues. A floor of eight doubles at 12,000 therefore opens the dialog already
 * filled in, instead of asking for a price the hostel has clearly already settled on.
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

const DEFAULT_ROOMS = 4;
const DEFAULT_ROOM = { type: DEFAULT_ROOM_TYPE, beds: String(bedsForRoomType(DEFAULT_ROOM_TYPE)) };

/**
 * Adds a floor's rooms from just two things: the first room number, how many rooms, and
 * each one's sharing. and rent and deposit are copied from rooms already on
 * the floor (0 on an empty floor; they are asked for when a resident is admitted). Any of these can be
 * changed later by editing the room. The backend creates them all together or not at all.
 */
export default function BulkRoomsModal({ show, floorId, floorName, existingRooms, floorLevel, onClose, onSaved }) {
  const { notify } = useToast();
  const [count, setCount] = useState(String(DEFAULT_ROOMS));
  const [plan, setPlan] = useState(Array(DEFAULT_ROOMS).fill(DEFAULT_ROOM));
  const [start, setStart] = useState('101');
  const [priceBook, setPriceBook] = useState({ byType: {}, commonType: null });
  const [formError, setFormError] = useState(null);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (!show) return;
    setCount(String(DEFAULT_ROOMS));
    setPlan(Array(DEFAULT_ROOMS).fill(DEFAULT_ROOM));
    setStart(suggestStartNumber(existingRooms, floorLevel));
    setPriceBook(pricingFromRooms(existingRooms));
    setFormError(null);
    setBusy(false);
    // A snapshot of the floor taken when the dialog opens.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [show]);

  const changeCount = (value) => {
    setCount(value);
    const n = Math.min(parseInt(value, 10) || 0, MAX_ROOMS_PER_BATCH);
    // New rooms copy the last one; an emptied box keeps what was typed until a number is back.
    if (n > 0) setPlan((list) => Array.from({ length: n }, (_, i) => list[i] ?? list[list.length - 1] ?? DEFAULT_ROOM));
  };

  const setRoom = (index, change) => setPlan((list) => list.map((r, i) => (i === index ? { ...r, ...change } : r)));

  // Picking a sharing sets the beds; types that do not imply a number keep what is there to be edited.
  const setSharing = (index, type) => {
    const implied = bedsForRoomType(type);
    setRoom(index, implied ? { type, beds: String(implied) } : { type });
  };

  const numbers = buildRooms(plan.length, start, {}).map((r) => r.roomNumber);
  const totalBeds = plan.reduce((sum, r) => sum + (parseInt(r.beds, 10) || 0), 0);

  const save = async (e) => {
    e?.preventDefault();
    const wanted = parseInt(count, 10);
    if (!(wanted >= 1 && wanted <= MAX_ROOMS_PER_BATCH)) {
      setFormError(`Enter between 1 and ${MAX_ROOMS_PER_BATCH} rooms.`);
      return;
    }
    if (numbers.some((n) => !n || n.length > 20)) {
      setFormError('Enter a first room number that ends in a digit, such as 101 or G01.');
      return;
    }
    const bad = plan.findIndex(({ beds }) => !(Number(beds) >= 1 && Number(beds) <= 30 && Number.isInteger(Number(beds))));
    if (bad >= 0) {
      setFormError(`Room ${numbers[bad]}: beds must be 1 to 30.`);
      return;
    }
    setFormError(null);
    setBusy(true);
    try {
      const created = await roomApi.createBulk({
        floorId: Number(floorId),
        rooms: plan.map(({ type: roomType, beds }, i) => {
          const known = priceBook.byType[roomType.toLowerCase()]
            || priceBook.byType[String(priceBook.commonType).toLowerCase()];
          return {
            roomNumber: numbers[i],
            roomType,
            totalBeds: Number(beds),
            monthlyRentPerBed: known?.monthlyRentPerBed || '0',
            securityDeposit: known?.securityDeposit || '0',
            amenities: null,
            status: 'AVAILABLE',
          };
        }),
      });
      notify(`${plan.length} rooms added with ${totalBeds} beds.`);
      onSaved?.(created);
    } catch (err) {
      const msg = errorMessage(err);
      setFormError(msg);
      if (err?.response?.status === 409) notify(msg, 'danger');
    } finally {
      setBusy(false);
    }
  };

  const footer = (
    <>
      <button type="button" className="btn btn-light" onClick={onClose} disabled={busy}>Cancel</button>
      <button type="button" className="btn btn-primary" onClick={save} disabled={busy}>
        {busy && <span className="spinner-border spinner-border-sm me-2" />}
        Add {plan.length} {plan.length === 1 ? 'room' : 'rooms'}
      </button>
    </>
  );

  return (
    <Modal show={show} title={`Add rooms${floorName ? ` to ${floorName}` : ''}`} onClose={onClose} footer={footer}>
      {formError && <div className="alert alert-danger py-2" role="alert">{formError}</div>}
      <form onSubmit={save} noValidate>
        <label className="form-label" htmlFor="bulk-start">First room number</label>
        <input id="bulk-start" className="form-control" value={start} maxLength={20} placeholder="e.g. 101, G01, A-1"
          onChange={(e) => setStart(e.target.value)} />
        <div className="form-text mb-3">The other rooms count up from this one.</div>

        <label className="form-label" htmlFor="bulk-count">How many rooms on this floor?</label>
        <input id="bulk-count" type="number" min={1} max={MAX_ROOMS_PER_BATCH} inputMode="numeric"
          className="form-control mb-3" value={count} onChange={(e) => changeCount(e.target.value)} />

        <div className="d-flex justify-content-between align-items-center mb-2">
          <span className="fw-semibold">Sharing in each room</span>
          <span className="badge bg-light text-dark border">{plan.length} rooms · {totalBeds} beds</span>
        </div>
        <div className="row g-2">
          {plan.map((room, i) => (
            // eslint-disable-next-line react/no-array-index-key
            <div className="col-12 col-sm-6" key={i}>
              <label className="form-label small mb-1" htmlFor={`bulk-type-${i}`}>Room {numbers[i]}</label>
              <div className="d-flex gap-1">
                <select id={`bulk-type-${i}`} className="form-select" value={room.type}
                  onChange={(e) => setSharing(i, e.target.value)}>
                  {roomTypeOptions(room.type).map((o) => <option key={o.value} value={o.value}>{o.label}</option>)}
                </select>
                {!bedsForRoomType(room.type) && (
                  <input type="number" min={1} max={30} inputMode="numeric" className="form-control"
                    style={{ maxWidth: 80 }} aria-label={`Room ${numbers[i]} beds`} value={room.beds}
                    onChange={(e) => setRoom(i, { beds: e.target.value })} />
                )}
              </div>
            </div>
          ))}
        </div>
      </form>
    </Modal>
  );
}
