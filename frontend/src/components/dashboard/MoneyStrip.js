import { Link } from 'react-router-dom';
import { money } from '../../utils/format';

const invoices = (status) => `/payments?tab=invoices&status=${status}`;
const count = (x) => x && `${x.count} invoice${x.count === 1 ? '' : 's'}`;

/** The money an owner checks first, from /api/dashboard/summary. */
export default function MoneyStrip({ s }) {
  const tiles = [
    { label: 'Collected today', value: s?.todayCollections, tone: 'green', to: '/payments?tab=payments' },
    { label: 'Collected this month', value: s?.monthCollections, tone: 'green', to: '/payments?tab=payments' },
    { label: 'Due today', value: s?.dueToday?.amount, sub: count(s?.dueToday), tone: 'orange', to: invoices('DUE_TODAY') },
    { label: 'Overdue', value: s?.overdue?.amount, sub: count(s?.overdue), tone: 'red', to: invoices('OVERDUE') },
    { label: 'Total outstanding', value: s?.totalOutstanding, sub: 'All unpaid bills', tone: 'blue', to: invoices('OPEN') },
  ];
  return (
    <section className="hh-money" aria-label="Money">
      {tiles.map((t) => {
        const value = s ? money(t.value) : '…';
        return (
          <Link key={t.label} to={t.to} className={`hh-money-tile tone-${t.tone}`} aria-label={`${t.label}: ${value}`}>
            <span className="hh-money-label">{t.label}</span>
            <span className="hh-money-value">{value}</span>
            {t.sub && <span className="hh-money-sub">{t.sub}</span>}
          </Link>
        );
      })}
    </section>
  );
}
