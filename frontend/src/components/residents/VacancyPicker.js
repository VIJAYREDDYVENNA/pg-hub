import { searchRooms, vacantRooms } from '@hostelhub/shared/vacancies';
import useApi from '../../hooks/useApi';
import useAutoRefresh from '../../hooks/useAutoRefresh';
import { roomApi } from '../../services/endpoints';
import { errorMessage } from '../../services/apiClient';

async function allRooms(hostelId) {
  const all = [];
  for (let page = 0; ; page += 1) {
    const res = await roomApi.list({ hostelId, page, size: 200 });
    all.push(...res.content);
    if (page + 1 >= (res.totalPages || 1)) break;
  }
  return all;
}

/** Every vacant bed in one hostel, room by room. `value` is the chosen bed id; `search` narrows the rooms. */
export default function VacancyPicker({ hostelId, value, onChoose, search }) {
  const { data, loading, error, reload } = useApi(
    () => (hostelId ? allRooms(hostelId) : Promise.resolve([])),
    [hostelId],
  );
  // A bed given to someone else while this form is open drops off the list.
  useAutoRefresh([reload]);
  const vacant = vacantRooms(data);
  const rooms = searchRooms(vacant, search);
  // The hostel is already chosen, so a card names the floor; the building only when there are several.
  const several = new Set((data || []).map((r) => r.buildingName)).size > 1;
  const places = new Map((data || []).map((r) => [r.id, several ? [r.buildingName, r.floorName].filter(Boolean).join(' · ') : r.floorName]));
  const total = rooms.reduce((sum, r) => sum + r.beds.length, 0);

  if (!hostelId) return <p className="text-muted-hh mb-0">Select a hostel to see its vacant beds.</p>;
  if (error) return <div className="alert alert-danger py-2 mb-0">{errorMessage(error)}</div>;
  if (loading) return <p className="text-muted-hh mb-0">Loading vacant beds…</p>;
  if (!vacant.length) return <div className="alert alert-warning py-2 mb-0">There is no vacant bed in this hostel.</div>;
  if (!rooms.length) return <p className="text-muted-hh">No vacant bed matches “{search.trim()}”.</p>;

  return (
    <>
      <p className="small text-muted-hh">{total} vacant {total === 1 ? 'bed' : 'beds'} in {rooms.length} {rooms.length === 1 ? 'room' : 'rooms'}</p>
      <div className="rf-rooms">
        {rooms.map((room) => (
          <div className="rf-room" key={room.id}>
            <div className="fw-semibold">{room.title}</div>
            <div className="small text-muted-hh mb-2">{[places.get(room.id), room.roomType].filter(Boolean).join(' · ')}</div>
            <div className="d-flex flex-wrap gap-1">
              {room.beds.map((bed) => (
                <button key={bed.id} type="button" aria-pressed={value === bed.id}
                  className={`btn btn-sm rf-bed ${value === bed.id ? 'btn-primary' : 'btn-outline-primary'}`}
                  onClick={() => onChoose(value === bed.id ? null : { ...bed, room })}>
                  Bed {bed.label}
                </button>
              ))}
            </div>
          </div>
        ))}
      </div>
    </>
  );
}
