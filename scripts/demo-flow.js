// End-to-end check of the demo flow against a RUNNING backend that uses mock WhatsApp and mock payments.
// It stops at once if either is real, so it can never message a phone or charge a card.
//
//   DEMO_OWNER_PASSWORD=... node scripts/demo-flow.js [http://localhost:8081]
//
// scripts/run-demo-flow.sh starts a throwaway backend for it, with its own database.
const BASE = (process.argv[2] || 'http://localhost:8081').replace(/\/+$/, '');
const EMAIL = process.env.DEMO_OWNER_EMAIL || 'owner@hostelhub.dev';
const PASSWORD = process.env.DEMO_OWNER_PASSWORD;

async function call(method, path, { token, body, raw } = {}) {
  const res = await fetch(`${BASE}/api${path}`, {
    method,
    headers: { ...(body ? { 'Content-Type': 'application/json' } : {}), ...(token ? { Authorization: `Bearer ${token}` } : {}) },
    body: body ? JSON.stringify(body) : undefined,
  });
  if (raw && res.ok) return res;
  const text = await res.text();
  const data = text ? JSON.parse(text) : null;
  if (!res.ok) throw new Error(`${method} ${path} -> ${res.status} ${data?.message || text} ${JSON.stringify(data?.fieldErrors || '')}`);
  return data;
}

function check(condition, label) {
  if (!condition) throw new Error(`FAILED: ${label}`);
  console.log(`  ok  ${label}`);
}

async function main() {
  if (!PASSWORD) throw new Error('Set DEMO_OWNER_PASSWORD (the local demo owner).');
  // A fresh database is still being seeded for a few seconds after the server reports healthy
  let owner;
  for (let i = 0; !owner; i += 1) {
    try {
      owner = (await call('POST', '/auth/sign-in', { body: { identifier: EMAIL, password: PASSWORD } })).accessToken;
    } catch (e) {
      if (i >= 5) throw e;
      await new Promise((r) => { setTimeout(r, 12000); });
    }
  }
  const whatsapp = await call('GET', '/whatsapp/status', { token: owner });
  const gateway = await call('GET', '/online-payments/config', { token: owner });
  if (!whatsapp.simulated || !gateway.simulated) {
    throw new Error(`Refusing to run: WhatsApp is ${whatsapp.mode}, payments are ${gateway.mode}. Both must be mock.`);
  }

  // A hostel with a free bed
  const hostels = await call('GET', '/hostels', { token: owner });
  let hostelId; let room; let bed;
  for (const h of hostels.content || hostels) {
    const rooms = await call('GET', `/rooms?hostelId=${h.id}&status=HAS_AVAILABLE&size=200`, { token: owner });
    room = rooms.content.find((r) => r.beds.some((b) => b.state === 'AVAILABLE'));
    if (room) { hostelId = h.id; bed = room.beds.find((b) => b.state === 'AVAILABLE'); break; }
  }
  check(bed, 'there is a free bed');

  const mobile = `7${String(Date.now()).slice(-9)}`;
  const resident = await call('POST', '/residents', { token: owner, body: { hostelId, fullName: 'Demo Flow Resident', mobile, whatsappOptIn: true } });
  check(resident.id, 'add resident');

  const today = new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Kolkata' }).format(new Date());
  await call('POST', '/admissions', { token: owner, body: {
    residentId: resident.id, bedId: bed.id, admissionDate: today, monthlyRent: String(bed.rent ?? room.monthlyRentPerBed),
    securityDeposit: String(room.securityDeposit ?? 0), billingCycle: 'MONTHLY', sendWhatsApp: true } });
  console.log('  ok  admit to bed');

  const messages = async (code) => (await call('GET', `/whatsapp/messages?residentId=${resident.id}&size=50`, { token: owner }))
    .content.filter((m) => m.templateCode === code);
  const wait = async (what, find) => {
    for (let i = 0; i < 20; i += 1) {
      const found = await find();
      if (found) return found;
      await new Promise((r) => { setTimeout(r, 500); });
    }
    throw new Error(`FAILED: timed out waiting for ${what}`);
  };
  const delivered = (m) => m && m.simulated && !['FAILED', 'SKIPPED_NO_CONSENT'].includes(m.status);
  check(await wait('admission message', async () => (await messages('ADMISSION_CONFIRMATION')).find(delivered)), 'admission WhatsApp');

  const open = (await call('GET', `/invoices?residentId=${resident.id}&status=OPEN&size=20`, { token: owner })).content;
  check(open.length > 0, 'admission raised an unpaid invoice');
  const invoice = open[0];
  const reminder = await call('POST', `/whatsapp/invoice-reminders/${invoice.id}`, { token: owner });
  check(delivered(reminder), 'send reminder');

  await call('PUT', `/residents/${resident.id}/portal-access`, { token: owner, body: { enabled: true } });
  const challenge = await call('POST', '/resident/auth/otp', { body: { mobile } });
  check(challenge.devCode, 'sign-in code issued (mock mode returns it)');
  const session = await call('POST', '/resident/auth/verify', { body: { challengeId: challenge.challengeId, code: challenge.devCode } });
  const me = session.accessToken;
  check(me, 'resident signs in with the code');

  const due = Number(invoice.balance ?? invoice.totalAmount);
  const order = await call('POST', `/resident/invoices/${invoice.id}/orders`, { token: me, body: { amount: due } });
  const attempt = await call('POST', '/resident/payments/confirm', { token: me, body: {
    providerOrderId: order.checkout.orderId, fields: { mock_payment_id: `pay_mock_${Date.now()}`, mock_outcome: 'SUCCESS' } } });
  check(attempt.status === 'SUCCEEDED' && attempt.paymentId, 'resident pays');

  check(await wait('payment message', async () => (await messages('PAYMENT_CONFIRMATION')).find(delivered)), 'payment confirmation WhatsApp');
  const receipt = await call('GET', `/resident/payments/${attempt.paymentId}/receipt.pdf`, { token: me, raw: true });
  const pdf = Buffer.from(await receipt.arrayBuffer());
  check(pdf.subarray(0, 4).toString() === '%PDF', `receipt PDF (${attempt.receiptNumber})`);

  const paid = await call('GET', `/invoices/${invoice.id}`, { token: owner });
  check((paid.status || paid.invoice?.status) === 'PAID', 'owner sees the invoice paid');
  console.log('\nDemo flow passed.');
}

main().catch((e) => { console.error(e.message); process.exit(1); });
