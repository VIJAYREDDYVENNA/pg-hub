/**
 * Display formatting shared by web and mobile. The date library is passed in, so each app keeps the one
 * copy it already has; it must be dayjs with the relativeTime plugin.
 */
export function createFormatters(dayjs) {
  const inr = new Intl.NumberFormat('en-IN', { style: 'currency', currency: 'INR', maximumFractionDigits: 2, minimumFractionDigits: 0 });
  const num = new Intl.NumberFormat('en-IN');

  /** Money values arrive from the API as decimal numbers/strings; they are only formatted here, never computed. */
  const money = (v) => (v === null || v === undefined || v === '' ? '—' : inr.format(Number(v)));
  const number = (v) => (v === null || v === undefined ? '—' : num.format(v));
  const date = (v) => (v ? dayjs(v).format('DD MMM YYYY') : '—');
  const shortDate = (v) => (v ? dayjs(v).format('DD MMM') : '—');
  const dateTime = (v) => (v ? dayjs(v).format('DD MMM YYYY, hh:mm A') : '—');
  const fromNow = (v) => (v ? dayjs(v).fromNow() : '');
  const today = () => dayjs().format('YYYY-MM-DD');
  const isoDate = (d) => dayjs(d).format('YYYY-MM-DD');
  const addDays = (n, from) => dayjs(from || undefined).add(n, 'day').format('YYYY-MM-DD');
  const label = (s) => (s ? String(s).replace(/_/g, ' ').toLowerCase().replace(/(^|\s)\S/g, (c) => c.toUpperCase()) : '');
  const percent = (v) => (v === null || v === undefined ? '—' : `${Number(v).toFixed(Number(v) % 1 === 0 ? 0 : 1)}%`);

  /** wa.me link to open a chat in the user's own WhatsApp app (no message is sent by the system). */
  const whatsappLink = (mobile, text = '') => {
    const digits = String(mobile || '').replace(/\D/g, '');
    const full = digits.length === 10 ? `91${digits}` : digits;
    return `https://wa.me/${full}${text ? `?text=${encodeURIComponent(text)}` : ''}`;
  };
  const telLink = (mobile) => `tel:${String(mobile || '').replace(/[^\d+]/g, '')}`;

  return {
    money, number, date, shortDate, dateTime, fromNow, today, isoDate, addDays, label, percent, whatsappLink, telLink,
  };
}

/**
 * Joins the parts of a place into one line, dropping blanks and any part that only repeats the one
 * before it. A hostel and its only building are often given the same name, and "Harini Mens PG ·
 * Harini Mens PG · 1st Floor" reads like a mistake; saying it once does not lose anything.
 */
export const placeLine = (...parts) => parts
  .map((p) => String(p ?? '').trim())
  .filter(Boolean)
  .reduce((out, p) => (out[out.length - 1]?.toLowerCase() === p.toLowerCase() ? out : [...out, p]), [])
  .join(' · ');
