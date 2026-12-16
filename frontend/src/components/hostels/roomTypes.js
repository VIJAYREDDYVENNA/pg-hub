/**
 * The room types offered in the room forms, and the bed count each one implies.
 *
 * The backend still stores roomType as free text, so this list is a convenience rather than a constraint:
 * rooms created before it existed (and the seed data, which uses "2 Sharing" and the like) keep whatever
 * they were given. The forms therefore treat an unrecognised type as a valid extra option instead of
 * quietly rewriting it.
 */

/** beds: the bed count a type implies, or null when the type says nothing about size. */
export const ROOM_TYPES = [
  { value: 'Single', beds: 1 },
  { value: 'Double', beds: 2 },
  { value: 'Triple', beds: 3 },
  { value: 'Four sharing', beds: 4 },
  { value: 'Five sharing', beds: 5 },
  { value: 'Six sharing', beds: 6 },
  { value: 'AC Double', beds: 2 },
  { value: 'AC Triple', beds: 3 },
  { value: 'Deluxe', beds: null },
  { value: 'Dormitory', beds: null },
  { value: 'Other', beds: null },
];

const WORD_BEDS = {
  single: 1, double: 2, twin: 2, triple: 3, quad: 4,
  one: 1, two: 2, three: 3, four: 4, five: 5, six: 6,
};

/**
 * The bed count implied by a room type, or null when it implies none.
 *
 * Also understands the shapes older data uses - "2 Sharing", "DOUBLE", "4-sharing" - so editing a room
 * created before this list existed still suggests a sensible number.
 */
export function bedsForRoomType(type) {
  const name = String(type || '').trim().toLowerCase();
  if (!name) return null;

  const known = ROOM_TYPES.find((t) => t.value.toLowerCase() === name);
  if (known) return known.beds;

  const digits = name.match(/(\d+)\s*[-\s]?\s*shar/) || name.match(/^(\d+)$/);
  if (digits) {
    const n = parseInt(digits[1], 10);
    return n >= 1 && n <= 30 ? n : null;
  }
  const word = Object.keys(WORD_BEDS).find((w) => name === w || name.endsWith(` ${w}`) || name.startsWith(`${w} `));
  return word ? WORD_BEDS[word] : null;
}

/**
 * Dropdown options for a room type field. An existing value that is not one of the standard types is kept
 * as its own option, so opening and saving an old room never changes its type behind the user's back.
 */
export function roomTypeOptions(currentValue) {
  const options = ROOM_TYPES.map((t) => ({
    value: t.value,
    label: t.beds ? `${t.value} (${t.beds} ${t.beds === 1 ? 'bed' : 'beds'})` : t.value,
  }));
  const current = String(currentValue || '').trim();
  if (current && !ROOM_TYPES.some((t) => t.value.toLowerCase() === current.toLowerCase())) {
    options.push({ value: current, label: `${current} (existing)` });
  }
  return options;
}

export const DEFAULT_ROOM_TYPE = 'Double';
