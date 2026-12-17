import assert from 'node:assert/strict';
import { test } from 'node:test';

import { createApi } from '../src/api/endpoints.js';
import { errorMessage } from '../src/api/errors.js';
import { attachSessionRefresh, checkSessionAlive, singleFlight } from '../src/api/session.js';
import { BILLING_CYCLES, OCCUPATIONS } from '../src/constants.js';
import { createFormatters, placeLine } from '../src/format.js';
import { can } from '../src/permissions.js';
import { isGuardianSame } from '../src/residents.js';
import { searchRooms } from '../src/vacancies.js';
import { check, MONEY_PATTERN, PASSWORD_RULE, PHONE } from '../src/validation.js';

const http = () => {
  const calls = [];
  const record = (method) => (url, ...rest) => {
    calls.push({ method, url, rest });
    return Promise.resolve({ data: { ok: true } });
  };
  return { calls, get: record('get'), post: record('post'), put: record('put'), delete: record('delete') };
};

test('empty filters are dropped and page 0 is kept', async () => {
  const client = http();
  await createApi(client).residentPortalApi.invoicesPage({ page: 0, size: 20, status: 'ALL', q: '' });
  assert.deepEqual(client.calls[0].rest[0], { params: { page: 0, size: 20 } });
  assert.equal(client.calls[0].url, '/resident/invoices');
});

test('money, percent and links', () => {
  const f = createFormatters(() => ({ format: () => 'x' }));
  assert.equal(f.money(125000), '₹1,25,000');
  assert.equal(f.money(''), '—');
  assert.equal(f.percent(33.333), '33.3%');
  assert.equal(f.whatsappLink('98765 43210'), 'https://wa.me/919876543210');
});

test('validation rules', () => {
  assert.equal(check('9876543210', { pattern: PHONE }), null);
  assert.equal(check('12', { pattern: PHONE }), PHONE.message);
  assert.equal(check('', { required: 'Needed' }), 'Needed');
  assert.equal(check('5000.505', { pattern: MONEY_PATTERN }), MONEY_PATTERN.message);
  assert.equal(check('Hostel2026', PASSWORD_RULE), null);
});

test('owners can do everything, others only what they hold', () => {
  assert.ok(can({ roles: ['OWNER'] }, 'PAYMENT_COLLECT'));
  assert.ok(can({ roles: ['MANAGER'], permissions: ['PAYMENT_VIEW'] }, 'PAYMENT_VIEW'));
  assert.ok(!can({ roles: ['RESIDENT'], permissions: [] }, 'PAYMENT_VIEW'));
  assert.ok(!can(null, 'PAYMENT_VIEW'));
});

test('one refresh however many callers', async () => {
  let runs = 0;
  const once = singleFlight(async () => { runs += 1; return runs; });
  assert.deepEqual(await Promise.all([once(), once()]), [1, 1]);
  assert.equal(await once(), 2);
});

test('a 401 is retried once after refreshing, and sign-in calls are not', async () => {
  let handler;
  let refreshed = 0;
  const api = Object.assign(() => Promise.resolve('retried'), {
    interceptors: { response: { use: (ok, fail) => { handler = fail; } } },
  });
  attachSessionRefresh(api, { refresh: async () => { refreshed += 1; }, onExpired: () => {} });
  assert.equal(await handler({ response: { status: 401 }, config: { url: '/residents' } }), 'retried');
  await assert.rejects(handler({ response: { status: 401 }, config: { url: '/auth/sign-in' } }));
  assert.equal(refreshed, 1);
});

test('a session is over only when refused twice', async () => {
  const refuse = () => Promise.reject({ response: { status: 401 } });
  assert.equal(await checkSessionAlive(refuse, 0), false);
  assert.equal(await checkSessionAlive(() => Promise.reject(new Error('offline')), 0), true);
});

test('messages for an unreachable server and a server error', () => {
  assert.match(errorMessage(new Error('x')), /Cannot reach/);
  assert.equal(errorMessage({ response: { data: { message: 'No bed' } } }), 'No bed');
});

test('vacant rooms are searched by number, floor and type', () => {
  const rooms = [
    { id: 1, title: 'Room 001', where: 'Ground Floor', roomType: 'Triple', beds: [{ label: 'C' }] },
    { id: 2, title: 'Room 101', where: '1st Floor', roomType: 'Double', beds: [{ label: 'B' }] },
  ];
  const found = (q) => searchRooms(rooms, q).map((r) => r.id);
  assert.deepEqual(found(''), [1, 2]);
  assert.deepEqual(found('101'), [2]);
  assert.deepEqual(found('ground triple'), [1]);
  assert.deepEqual(found('1st double'), [2]);
  assert.deepEqual(found('999'), []);
});

test('a place line says a repeated name once and skips blanks', () => {
  assert.equal(placeLine('Harini', 'harini', '', null, '1st Floor'), 'Harini · 1st Floor');
});

test('the guardian is the emergency contact only when both details match', () => {
  const contact = { emergencyContactName: 'Sita', emergencyContactPhone: '9876543210' };
  assert.equal(isGuardianSame({ ...contact, guardianName: 'Sita', guardianPhone: '9876543210' }), true);
  assert.equal(isGuardianSame({ ...contact, guardianName: 'Sita', guardianPhone: '' }), false);
  assert.equal(isGuardianSame({}), false);
});

test('occupations and billing cycles are offered', () => {
  assert.ok(OCCUPATIONS.includes('Student'));
  assert.deepEqual(BILLING_CYCLES.map((c) => c.value), ['MONTHLY', 'QUARTERLY', 'HALF_YEARLY', 'YEARLY', 'CUSTOM']);
});
