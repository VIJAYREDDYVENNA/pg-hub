import { placeLine } from './format.js';

/**
 * The free beds of a hostel, from its room list, grouped room by room for picking one.
 * Reserved, occupied and out-of-service beds are left out.
 */
export function vacantRooms(rooms) {
  return (rooms || [])
    .map((room) => ({
      id: room.id,
      title: `Room ${room.roomNumber}`,
      where: placeLine(room.buildingName, room.floorName),
      roomType: room.roomType,
      deposit: Number(room.securityDeposit) || 0,
      beds: (room.beds || []).filter((b) => b.state === 'AVAILABLE')
        .map((b) => ({ id: b.id, label: b.label, rent: Number(b.rent ?? room.monthlyRentPerBed) || 0 })),
    }))
    .filter((room) => room.beds.length > 0);
}

/** Rooms from vacantRooms that match every word typed: room number, building, floor or room type. */
export function searchRooms(rooms, query) {
  const words = String(query || '').toLowerCase().split(/\s+/).filter(Boolean);
  if (!words.length) return rooms;
  return rooms.filter((room) => {
    const text = [room.title, room.where, room.roomType].join(' ').toLowerCase();
    return words.every((word) => text.includes(word));
  });
}
