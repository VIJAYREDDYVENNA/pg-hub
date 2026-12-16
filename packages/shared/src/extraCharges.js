/** Extra charges: an amount added to every tenant of chosen hostels, once or every month. */

export const CHARGE_FREQUENCIES = [
  { value: 'ONE_TIME', label: 'One time' },
  { value: 'MONTHLY', label: 'Every month' },
];

const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

/** "2027-01-01" becomes "Jan 2027". */
export const monthName = (iso) => (iso ? `${MONTHS[Number(iso.slice(5, 7)) - 1]} ${iso.slice(0, 4)}` : '');

/** The first day of this month (offset 0) or a later one, as the server expects it. */
export function monthStart(offset = 0, today = new Date()) {
  const d = new Date(today.getFullYear(), today.getMonth() + offset, 1);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-01`;
}

/** The months an owner can pick from: this one and the next eleven. */
export const monthChoices = (today = new Date()) => Array.from({ length: 12 }, (_, i) => {
  const value = monthStart(i, today);
  return { value, label: i === 0 ? `This month (${monthName(value)})` : monthName(value) };
});

/** "One time, Jan 2027" or "Every month from Jan 2027 until removed". */
export function chargeSchedule(c) {
  if (c.frequency === 'ONE_TIME') return `One time, ${monthName(c.startMonth)}`;
  return `Every month from ${monthName(c.startMonth)} ${c.endMonth ? `to ${monthName(c.endMonth)}` : 'until removed'}`;
}

/** The first problem with a new charge, or null. */
export function extraChargeError({ title, amount, hostelIds, frequency, startMonth, endMonth }) {
  if (!String(title || '').trim()) return 'Enter a title';
  if (!/^\d+(\.\d{1,2})?$/.test(String(amount).trim()) || Number(amount) < 1) return 'Enter an amount of at least 1';
  if (!hostelIds?.length) return 'Choose at least one hostel';
  if (frequency === 'MONTHLY' && endMonth && endMonth < startMonth) return 'The last month cannot be before the first';
  return null;
}
