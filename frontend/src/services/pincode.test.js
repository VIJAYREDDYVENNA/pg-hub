import { lookupPincode, isValidPincode } from './pincode';

const ok = (postOffices) => ({
  ok: true,
  json: async () => [{ Status: 'Success', PostOffice: postOffices }],
});

describe('isValidPincode', () => {
  test('accepts exactly six digits', () => {
    expect(isValidPincode('500034')).toBe(true);
    expect(isValidPincode(' 500034 ')).toBe(true);
  });

  test('rejects anything else', () => {
    expect(isValidPincode('50003')).toBe(false);
    expect(isValidPincode('5000345')).toBe(false);
    expect(isValidPincode('50003a')).toBe(false);
    expect(isValidPincode('')).toBe(false);
    expect(isValidPincode(null)).toBe(false);
  });
});

describe('lookupPincode', () => {
  beforeEach(() => { global.fetch = jest.fn(); });
  afterEach(() => { delete global.fetch; });

  test('returns the district and state of the first post office', async () => {
    global.fetch.mockResolvedValue(ok([
      { Name: 'Banjara Hills', District: 'Hyderabad', State: 'Telangana' },
      { Name: 'Somewhere else', District: 'Hyderabad', State: 'Telangana' },
    ]));
    // A fresh code each test: results are cached for the life of the session.
    await expect(lookupPincode('500034')).resolves.toEqual({
      city: 'Hyderabad', state: 'Telangana', district: 'Hyderabad',
    });
  });

  test('a malformed PIN code is not sent to the service at all', async () => {
    await expect(lookupPincode('123')).resolves.toBeNull();
    expect(global.fetch).not.toHaveBeenCalled();
  });

  test('an unknown PIN code resolves to null', async () => {
    global.fetch.mockResolvedValue({ ok: true, json: async () => [{ Status: 'Error', PostOffice: null }] });
    await expect(lookupPincode('999999')).resolves.toBeNull();
  });

  test('a failing service resolves to null rather than throwing, so the form stays usable', async () => {
    global.fetch.mockRejectedValue(new Error('offline'));
    await expect(lookupPincode('400001')).resolves.toBeNull();

    global.fetch.mockResolvedValue({ ok: false, json: async () => ({}) });
    await expect(lookupPincode('400002')).resolves.toBeNull();
  });

  test('a repeated lookup is served from the cache', async () => {
    global.fetch.mockResolvedValue(ok([{ Name: 'Koramangala', District: 'Bengaluru', State: 'Karnataka' }]));
    await lookupPincode('560034');
    await lookupPincode('560034');
    expect(global.fetch).toHaveBeenCalledTimes(1);
  });
});
