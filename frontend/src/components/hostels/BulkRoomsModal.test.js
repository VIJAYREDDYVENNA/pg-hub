import {
  nextRoomNumber, buildRooms, buildRoomsFromGroups, suggestStartNumber, pricingFromRooms,
  mergePricing,
} from './BulkRoomsModal';

describe('nextRoomNumber', () => {
  test('counts up a plain number', () => {
    expect(nextRoomNumber('101')).toBe('102');
    expect(nextRoomNumber('9')).toBe('10');
  });

  test('keeps any prefix', () => {
    expect(nextRoomNumber('A-01')).toBe('A-02');
    expect(nextRoomNumber('G7')).toBe('G8');
    expect(nextRoomNumber('Block B 204')).toBe('Block B 205');
  });

  test('keeps zero padding until the number outgrows it', () => {
    expect(nextRoomNumber('007')).toBe('008');
    expect(nextRoomNumber('099')).toBe('100');
    expect(nextRoomNumber('99')).toBe('100');
  });

  test('gives up when there is no trailing number to count on', () => {
    expect(nextRoomNumber('Annexe')).toBe('');
    expect(nextRoomNumber('')).toBe('');
    expect(nextRoomNumber(null)).toBe('');
  });
});

describe('buildRooms', () => {
  const defaults = { roomType: 'Double', totalBeds: 2, monthlyRentPerBed: '5000' };

  test('numbers the requested rooms on from the start value', () => {
    const rooms = buildRooms(3, '101', defaults);
    expect(rooms.map((r) => r.roomNumber)).toEqual(['101', '102', '103']);
  });

  test('every room carries the batch defaults', () => {
    const rooms = buildRooms(2, '201', defaults);
    rooms.forEach((room) => {
      expect(room.roomType).toBe('Double');
      expect(room.totalBeds).toBe(2);
      expect(room.monthlyRentPerBed).toBe('5000');
    });
  });

  test('rooms are independent objects, so editing one does not change the rest', () => {
    const rooms = buildRooms(2, '101', defaults);
    rooms[0].totalBeds = 4;
    expect(rooms[1].totalBeds).toBe(2);
  });

  test('a start value with no trailing number leaves the later rooms to be filled in by hand', () => {
    const rooms = buildRooms(3, 'Annexe', defaults);
    expect(rooms.map((r) => r.roomNumber)).toEqual(['Annexe', '', '']);
  });
});

describe('suggestStartNumber', () => {
  const rooms = (...numbers) => numbers.map((roomNumber) => ({ roomNumber }));

  test('carries on after the highest room already on the floor', () => {
    expect(suggestStartNumber(rooms('201', '202', '203', '204', '205'), 2)).toBe('206');
  });

  test('keeps the prefix and the zero padding the floor already uses', () => {
    expect(suggestStartNumber(rooms('A-01', 'A-02', 'A-09'), 1)).toBe('A-10');
  });

  test('ignores rooms whose number has no digits to count on', () => {
    expect(suggestStartNumber(rooms('301', 'Store', '302'), 3)).toBe('303');
  });

  test('follows the prefix most of the floor uses, not a stray one', () => {
    expect(suggestStartNumber(rooms('401', '402', '403', 'B-900'), 4)).toBe('404');
  });

  test('an empty floor starts at its own level', () => {
    expect(suggestStartNumber([], 2)).toBe('201');
    expect(suggestStartNumber(undefined, 5)).toBe('501');
  });

  test('falls back to 101 when the level says nothing useful', () => {
    expect(suggestStartNumber([], 0)).toBe('101');
    expect(suggestStartNumber([], undefined)).toBe('101');
  });
});

describe('pricingFromRooms', () => {
  const floor = [
    { roomNumber: '201', roomType: 'Double', totalBeds: 2, monthlyRentPerBed: '12000.00', securityDeposit: '5000.00' },
    { roomNumber: '202', roomType: 'Double', totalBeds: 2, monthlyRentPerBed: '12000.00', securityDeposit: '5000.00' },
    { roomNumber: '203', roomType: 'Triple', totalBeds: 3, monthlyRentPerBed: '10500.50', securityDeposit: '4000.00' },
  ];

  test('reads what the floor already charges for each sharing type', () => {
    const { byType } = pricingFromRooms(floor);
    expect(byType.double).toMatchObject({
      roomType: 'Double', totalBeds: 2, monthlyRentPerBed: '12000', securityDeposit: '5000',
    });
    expect(byType.triple.monthlyRentPerBed).toBe('10500.5');
  });

  test('the sharing type with the most rooms is the one to continue with', () => {
    expect(pricingFromRooms(floor).commonType).toBe('Double');
  });

  test('an empty floor prices nothing', () => {
    expect(pricingFromRooms([])).toEqual({ byType: {}, commonType: null });
    expect(pricingFromRooms(undefined).commonType).toBeNull();
  });

  test('rooms with no type recorded are skipped', () => {
    const { byType, commonType } = pricingFromRooms([{ roomNumber: '301', roomType: '' }]);
    expect(byType).toEqual({});
    expect(commonType).toBeNull();
  });

  test('a missing price stays empty rather than becoming a stray zero', () => {
    const { byType } = pricingFromRooms([{ roomType: 'Deluxe', totalBeds: 4, monthlyRentPerBed: null }]);
    expect(byType.deluxe.monthlyRentPerBed).toBe('');
  });
});

describe('mergePricing', () => {
  const hostel = pricingFromRooms([
    { roomType: 'Double', totalBeds: 2, monthlyRentPerBed: '12000.00', securityDeposit: '5000.00' },
    { roomType: 'Double', totalBeds: 2, monthlyRentPerBed: '12000.00', securityDeposit: '5000.00' },
    { roomType: 'Triple', totalBeds: 3, monthlyRentPerBed: '9000.00', securityDeposit: '4000.00' },
  ]);

  test('an empty floor is priced from the rest of the hostel', () => {
    const book = mergePricing(pricingFromRooms([]), hostel);
    expect(book.byType.double.monthlyRentPerBed).toBe('12000');
    expect(book.byType.triple.securityDeposit).toBe('4000');
    expect(book.commonType).toBe('Double');
    expect(book.fromFloor).toBe(false);
  });

  test("the floor's own rooms win where both know a sharing type", () => {
    const floor = pricingFromRooms([
      { roomType: 'Double', totalBeds: 2, monthlyRentPerBed: '14000.00', securityDeposit: '6000.00' },
    ]);
    const book = mergePricing(floor, hostel);
    expect(book.byType.double.monthlyRentPerBed).toBe('14000');
    // A type the floor has never had still falls back to the hostel.
    expect(book.byType.triple.monthlyRentPerBed).toBe('9000');
    expect(book.fromFloor).toBe(true);
  });

  test('a hostel with no rooms at all prices nothing', () => {
    const book = mergePricing(pricingFromRooms([]), pricingFromRooms([]));
    expect(book.byType).toEqual({});
    expect(book.commonType).toBeNull();
  });
});

describe('buildRoomsFromGroups', () => {
  const groups = [
    { roomType: 'Double', totalBeds: 2, count: 4, monthlyRentPerBed: '12000', securityDeposit: '5000' },
    { roomType: 'Triple', totalBeds: 3, count: 2, monthlyRentPerBed: '10500', securityDeposit: '4000' },
  ];

  test('numbering runs straight through the sharing types', () => {
    const rooms = buildRoomsFromGroups(groups, '201');
    expect(rooms.map((r) => r.roomNumber)).toEqual(['201', '202', '203', '204', '205', '206']);
  });

  test('each room keeps its own type, size and pricing', () => {
    const rooms = buildRoomsFromGroups(groups, '201');
    expect(rooms[3]).toMatchObject({
      roomType: 'Double', totalBeds: 2, monthlyRentPerBed: '12000', securityDeposit: '5000',
    });
    expect(rooms[4]).toMatchObject({
      roomType: 'Triple', totalBeds: 3, monthlyRentPerBed: '10500', securityDeposit: '4000',
    });
  });

  test('a row with no rooms asked for contributes nothing', () => {
    const rooms = buildRoomsFromGroups([
      { ...groups[0], count: 0 },
      { ...groups[1], count: '' },
      { roomType: 'Single', totalBeds: 1, count: 2, monthlyRentPerBed: '9000', securityDeposit: '0' },
    ], '101');
    expect(rooms.map((r) => r.roomNumber)).toEqual(['101', '102']);
    expect(rooms[0].roomType).toBe('Single');
  });

  test('no rows at all produces no rooms', () => {
    expect(buildRoomsFromGroups([], '101')).toEqual([]);
    expect(buildRoomsFromGroups(undefined, '101')).toEqual([]);
  });
});
