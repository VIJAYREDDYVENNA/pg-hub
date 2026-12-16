import { vacantRooms } from '@hostelhub/shared/vacancies';
import useApi from '../../hooks/useApi';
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

/** Every vacant bed in one hostel, room by room. `value` is the chosen bed id. */
export default function VacancyPicker({ hostelId, value, onChoose }) {
  const { data, loading, error } = useApi(
    () => (hostelId ? allRooms(hostelId) : Promise.resolve([])),
    [hostelId],
  );
  const rooms = vacantRooms(data);
  const total = rooms.reduce((sum, r) => sum + r.beds.length, 0);

  if (!hostelId) return <p className="text-muted-hh mb-0">Select a hostel to see its vacant beds.</p>;
  if (error) return <div className="alert alert-danger py-2 mb-0">{errorMessage(error)}</div>;
  if (loading) return <p className="text-muted-hh mb-0">Loading vacant beds…</p>;
  if (!total) return <div className="alert alert-warning py-2 mb-0">There is no vacant bed in this hostel.</div>;

  return (
    <>
      <p className="small text-muted-hh">{total} vacant {total === 1 ? 'bed' : 'beds'} in {rooms.length} {rooms.length === 1 ? 'room' : 'rooms'}</p>
      <div className="row g-2">
        {rooms.map((room) => (
          <div className="col-12 col-sm-6 col-lg-4 col-xxl-3" key={room.id}>
            <div className="border rounded p-2 h-100">
              <div className="fw-semibold">{room.title}</div>
              <div className="small text-muted-hh mb-2">{room.where} · {room.roomType}</div>
              <div className="d-flex flex-wrap gap-1">
                {room.beds.map((bed) => (
                  <button key={bed.id} type="button" aria-pressed={value === bed.id}
                    className={`btn btn-sm ${value === bed.id ? 'btn-primary' : 'btn-outline-primary'}`}
                    onClick={() => onChoose(value === bed.id ? null : { ...bed, room })}>
                    Bed {bed.label}
                  </button>
                ))}
              </div>
            </div>
          </div>
        ))}
      </div>
    </>
  );
}
