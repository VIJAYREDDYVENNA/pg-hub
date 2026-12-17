import { useMemo, useState } from 'react';
import useApi from '../../hooks/useApi';
import { roomApi } from '../../services/endpoints';
import { AsyncContent } from '../common/States';
import { money } from '../../utils/format';
import Icon from '../common/Icon';

/**
 * Lists rooms with free beds in a hostel (grouped by building / floor) and lets the user pick one AVAILABLE
 * bed. The room's taken beds are shown beside them, named and not choosable, so the choice is made with
 * the whole room in view rather than one free slot out of context.
 * With allowReserved, a bed booked ahead can be chosen too, so that guest can be admitted into it.
 * onSelect({ bed, room }) — room is the RoomView from the API (rent, deposit, location).
 */
/** Who a bed is spoken for by, in as few words as the row has room for. */
function bedTakenBy(bed) {
  if (bed.resident?.name) return bed.resident.name;
  if (bed.resident) return 'Occupied';
  if (bed.reservation) return `Reserved${bed.reservation.guestName ? ` · ${bed.reservation.guestName}` : ''}`;
  if (bed.maintenance || bed.state === 'UNDER_MAINTENANCE') return 'Under maintenance';
  return 'Not available';
}

// Every room, page by page: the "has a free bed" filter would hide rooms whose only free bed is reserved.
async function allRooms(hostelId) {
  const content = [];
  for (let page = 0; ; page += 1) {
    const res = await roomApi.list({ hostelId, page, size: 200 });
    content.push(...res.content);
    if (page + 1 >= (res.totalPages || 1)) return { content };
  }
}

export default function BedPicker({ hostelId, selectedBedId, onSelect, excludeBedId, initialRoomId, allowReserved = false }) {
  const takeable = (b) => b.state === 'AVAILABLE' || (allowReserved && b.state === 'RESERVED' && !!b.reservation);
  const [q, setQ] = useState('');
  const { data: found, loading, error, reload } = useApi(
    () => {
      if (!hostelId) return Promise.resolve(null);
      return allowReserved ? allRooms(hostelId) : roomApi.list({ hostelId, status: 'HAS_AVAILABLE', size: 200 });
    },
    [hostelId, allowReserved],
  );
  const data = useMemo(
    () => (found && allowReserved ? { content: found.content.filter((r) => r.beds.some(takeable)) } : found),
    [found, allowReserved], // eslint-disable-line react-hooks/exhaustive-deps
  );

  const groups = useMemo(() => {
    const rooms = (data?.content || []).filter((r) => !q.trim() || r.roomNumber.toLowerCase().includes(q.trim().toLowerCase())
      || (r.roomType || '').toLowerCase().includes(q.trim().toLowerCase()));
    const map = new Map();
    rooms.forEach((r) => {
      const key = `${r.buildingId}-${r.floorId}`;
      if (!map.has(key)) map.set(key, { key, title: `${r.buildingName} · ${r.floorName}`, level: r.floorLevel, building: r.buildingName, rooms: [] });
      map.get(key).rooms.push(r);
    });
    return [...map.values()].sort((a, b) => a.building.localeCompare(b.building) || a.level - b.level);
  }, [data, q]);

  if (!hostelId) return <div className="text-muted-hh small py-3">Select a hostel to see free beds.</div>;
  const total = data?.content?.length || 0;

  return (
    <AsyncContent loading={loading} error={error} onRetry={reload} compact empty={data && total === 0}
      emptyProps={{ icon: 'bi-door-closed', title: 'No free beds in this hostel', message: 'Every bed is occupied, reserved or under maintenance.' }}>
      {total > 6 && (
        <div className="hh-search mb-3" style={{ maxWidth: 320 }}>
          <Icon className="bi bi-search" aria-hidden="true" />
          <input type="search" className="form-control" placeholder="Filter by room number or type" aria-label="Filter rooms" value={q} onChange={(e) => setQ(e.target.value)} />
        </div>
      )}
      {groups.length === 0 && total > 0 && <div className="small text-muted-hh">No rooms match "{q}".</div>}
      {groups.map((g) => (
        <fieldset key={g.key} className="mb-3">
          <legend className="small fw-bold text-muted-hh text-uppercase mb-2" style={{ fontSize: '.75rem', letterSpacing: '.04em' }}>
            <Icon className="bi bi-layers me-1" aria-hidden="true" />{g.title}
          </legend>
          <div className="row g-2">
            {g.rooms.map((r) => {
              const freeBeds = r.beds.filter((b) => takeable(b) && b.id !== excludeBedId);
              // Beds that are spoken for are shown too, named and not choosable: who a room already
              // holds is half the decision, and a room that looks like one free bed out of nowhere
              // tells you nothing about who the resident would be sharing with.
              const takenBeds = r.beds.filter((b) => !takeable(b) || b.id === excludeBedId);
              const highlight = initialRoomId && Number(initialRoomId) === r.id;
              return (
                <div className="col-12 col-sm-6 col-xl-4" key={r.id}>
                  <div className={`hh-list-card h-100 mb-0 ${highlight ? 'border-primary' : ''}`}>
                    <div className="d-flex justify-content-between align-items-start gap-2">
                      <div>
                        <div className="fw-bold">Room {r.roomNumber}</div>
                        <div className="small text-muted-hh">{r.roomType} · {r.occupiedBeds}/{r.totalBeds} occupied</div>
                      </div>
                      <div className="text-end small">
                        <div className="fw-semibold">{money(r.monthlyRentPerBed)}<span className="text-muted-hh fw-normal">/mo</span></div>
                        <div className="text-muted-hh">Deposit {money(r.securityDeposit)}</div>
                      </div>
                    </div>
                    <div className="d-flex flex-wrap gap-2 mt-2" role="radiogroup" aria-label={`Beds in room ${r.roomNumber}`}>
                      {freeBeds.length === 0 && <span className="small text-muted-hh">No other free bed</span>}
                      {takenBeds.map((b) => {
                        const by = b.id === excludeBedId ? 'Here now' : bedTakenBy(b);
                        return (
                          <button key={b.id} type="button" disabled className="btn btn-sm btn-light" style={{ minWidth: 64 }}
                            title={`Bed ${b.label} · ${by}`}>
                            <Icon className="bi bi-person-fill me-1" aria-hidden="true" />Bed {b.label}
                            <div className="small text-truncate" style={{ maxWidth: 120 }}>{by}</div>
                          </button>
                        );
                      })}
                      {freeBeds.map((b) => {
                        const active = selectedBedId === b.id;
                        return (
                          <button key={b.id} type="button" role="radio" aria-checked={active}
                            className={`btn btn-sm ${active ? 'btn-primary' : 'btn-light'}`} style={{ minWidth: 64 }}
                            onClick={() => onSelect({ bed: b, room: r })}
                            title={`Bed ${b.label} · ${money(b.rent)} / month`}>
                            <Icon className={`bi ${active ? 'bi-check-circle-fill' : 'bi-circle'} me-1`} aria-hidden="true" />Bed {b.label}
                            {String(b.rent) !== String(r.monthlyRentPerBed) && Number(b.rent) !== Number(r.monthlyRentPerBed) && <div className="small">{money(b.rent)}</div>}
                            {b.reservation && <div className="small text-truncate" style={{ maxWidth: 120 }}>{bedTakenBy(b)}</div>}
                          </button>
                        );
                      })}
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        </fieldset>
      ))}
    </AsyncContent>
  );
}
