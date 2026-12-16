import { bedsForRoomType, roomTypeOptions, ROOM_TYPES } from './roomTypes';

describe('bedsForRoomType', () => {
  test('the standard types imply their bed count', () => {
    expect(bedsForRoomType('Single')).toBe(1);
    expect(bedsForRoomType('Double')).toBe(2);
    expect(bedsForRoomType('Triple')).toBe(3);
    expect(bedsForRoomType('Four sharing')).toBe(4);
    expect(bedsForRoomType('AC Triple')).toBe(3);
  });

  test('types that say nothing about size imply no count', () => {
    expect(bedsForRoomType('Dormitory')).toBeNull();
    expect(bedsForRoomType('Deluxe')).toBeNull();
  });

  test('matching ignores case and surrounding space', () => {
    expect(bedsForRoomType('  double  ')).toBe(2);
    expect(bedsForRoomType('FOUR SHARING')).toBe(4);
  });

  test('the shapes older data uses are still understood', () => {
    // Seeded and legacy rooms carry values like these rather than the names in ROOM_TYPES.
    expect(bedsForRoomType('2 Sharing')).toBe(2);
    expect(bedsForRoomType('4-sharing')).toBe(4);
    expect(bedsForRoomType('DOUBLE')).toBe(2);
  });

  test('anything unrecognised implies nothing rather than guessing', () => {
    expect(bedsForRoomType('')).toBeNull();
    expect(bedsForRoomType(null)).toBeNull();
    expect(bedsForRoomType('Penthouse')).toBeNull();
    expect(bedsForRoomType('99 sharing')).toBeNull();
  });
});

describe('roomTypeOptions', () => {
  test('offers every standard type, labelling the ones with a known size', () => {
    const options = roomTypeOptions();
    expect(options).toHaveLength(ROOM_TYPES.length);
    expect(options.find((o) => o.value === 'Double').label).toBe('Double (2 beds)');
    expect(options.find((o) => o.value === 'Single').label).toBe('Single (1 bed)');
    expect(options.find((o) => o.value === 'Dormitory').label).toBe('Dormitory');
  });

  test('keeps an existing non-standard type so editing cannot silently change it', () => {
    const options = roomTypeOptions('2 Sharing');
    expect(options).toHaveLength(ROOM_TYPES.length + 1);
    expect(options[options.length - 1]).toEqual({ value: '2 Sharing', label: '2 Sharing (existing)' });
  });

  test('a standard type is not duplicated, whatever its case', () => {
    expect(roomTypeOptions('double')).toHaveLength(ROOM_TYPES.length);
  });
});
