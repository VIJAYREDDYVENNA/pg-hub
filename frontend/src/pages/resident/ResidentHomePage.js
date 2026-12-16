import { Link } from 'react-router-dom';
import useApi from '../../hooks/useApi';
import useAutoRefresh from '../../hooks/useAutoRefresh';
import { residentPortalApi } from '../../services/endpoints';
import { AsyncContent } from '../../components/common/States';
import ResidentPageHeader from '../../components/resident/ResidentPageHeader';
import Icon from '../../components/common/Icon';
import { useAuth } from '../../context/AuthContext';
import { date, dateTime, money } from '../../utils/format';

const greeting = () => {
  const h = new Date().getHours();
  if (h < 12) return 'Good morning';
  if (h < 17) return 'Good afternoon';
  return 'Good evening';
};

const firstName = (full) => String(full || '').trim().split(/\s+/)[0] || '';

export default function ResidentHomePage() {
  const { user } = useAuth();
  const { data, loading, error, reload } = useApi(() => residentPortalApi.dashboard(), []);
  useAutoRefresh([reload]);

  return (
    <AsyncContent loading={loading} error={error} onRetry={reload}>
      {data && (
        <>
          <ResidentPageHeader
            title={`${greeting()}${firstName(user?.fullName) ? `, ${firstName(user.fullName)}` : ''}`}
            subtitle={data.stay?.hostelName
              ? `Here is where things stand at ${data.stay.hostelName}.`
              : 'Here is where things stand.'}
          />

          {/* The whole of the resident-facing notification for document requests. */}
          {data.pendingDocumentCount > 0 && (
            <div className="alert alert-warning py-2 small d-flex align-items-center gap-2">
              <Icon className="bi bi-folder2-open" aria-hidden="true" />
              <span>
                The hostel has asked you for{' '}
                <strong>{data.pendingDocumentCount} document{data.pendingDocumentCount === 1 ? '' : 's'}</strong>.
              </span>
              <Link to="/resident/documents" className="ms-auto fw-semibold text-nowrap">Send them</Link>
            </div>
          )}

          <Hero stay={data.stay} balance={data.outstandingBalance} dueDate={data.nextDueDate}
            openInvoices={data.openInvoiceCount} readOnly={user?.readOnly} />

          <div className="hh-res-actions mt-3">
            <Action to="/resident/payments" icon="bi-receipt" tone="blue" title="Bills"
              hint={data.openInvoiceCount > 0
                ? `${data.openInvoiceCount} unpaid`
                : 'All settled'} />
            <Action to="/resident/complaints" icon="bi-tools" tone="amber" title="Report an issue"
              hint={data.openComplaints > 0 ? `${data.openComplaints} open` : 'Nothing open'} />
            <Action to="/resident/documents" icon="bi-folder2-open" tone="blue" title="Documents"
              hint={data.pendingDocumentCount > 0
                ? `${data.pendingDocumentCount} to send`
                : 'Nothing to send'} />
            <Action to="/resident/notices" icon="bi-megaphone" tone="green" title="Notices"
              hint={data.announcements?.length ? `${data.announcements.length} recent` : 'Nothing new'} />
            <Action to="/resident/stay" icon="bi-person" tone="slate" title="My stay"
              hint="Details and leaving" />
          </div>

          {/* On a laptop the room details and the notice feed sit side by side rather than
              stacking into one tall ribbon. */}
          <div className="row g-3 mt-0">
            <div className="col-12 col-xl-5">
              <StayCard stay={data.stay} />
            </div>
            <div className="col-12 col-xl-7">
              <NoticesCard announcements={data.announcements} />
            </div>
          </div>
        </>
      )}
    </AsyncContent>
  );
}

/** The headline panel: what is owed, or the all-clear, plus where the resident lives. */
function Hero({ stay, balance, dueDate, openInvoices, readOnly }) {
  const owes = Number(balance) > 0;
  return (
    <section className="hh-res-hero" aria-label="Account summary">
      <div className="d-flex justify-content-between align-items-start gap-3 flex-wrap">
        <div className="min-w-0">
          <div className="hh-res-hero-label">{owes ? 'Outstanding balance' : 'Your balance'}</div>
          <p className="hh-res-hero-amount">{money(owes ? balance : 0)}</p>
          <div className="hh-res-hero-meta">
            {owes ? (
              <>
                {dueDate && <span><Icon className="bi bi-calendar-event me-1" />Due by {date(dueDate)}</span>}
                {openInvoices > 1 && <span><Icon className="bi bi-receipt me-1" />Across {openInvoices} bills</span>}
              </>
            ) : (
              <span><Icon className="bi bi-check-circle me-1" />Nothing due right now</span>
            )}
          </div>
        </div>

        {owes && !readOnly && (
          <Link to="/resident/payments" className="btn btn-light btn-lg">
            <Icon className="bi bi-lightning-charge-fill me-1" />Pay now
          </Link>
        )}
      </div>

      {stay && (
        <div className="d-flex flex-wrap gap-2 mt-3">
          {stay.hostelName && (
            <span className="hh-res-chip"><Icon className="bi bi-buildings" />{stay.hostelName}</span>
          )}
          <span className="hh-res-chip">
            <Icon className="bi bi-door-closed" />
            {stay.roomNumber ? `Room ${stay.roomNumber}` : 'Room not assigned'}
            {stay.bedLabel ? ` · Bed ${stay.bedLabel}` : ''}
          </span>
          {stay.expectedCheckoutDate && (
            <span className="hh-res-chip">
              <Icon className="bi bi-calendar-check" />Leaving {date(stay.expectedCheckoutDate)}
            </span>
          )}
        </div>
      )}
    </section>
  );
}

function Action({ to, icon, tone, title, hint }) {
  return (
    <Link to={to} className="hh-res-action">
      <span className="hh-res-chip-icon" data-tone={tone} aria-hidden="true">
        <Icon className={`bi ${icon}`} />
      </span>
      <span className="hh-res-action-text">
        <strong>{title}</strong>
        <span>{hint}</span>
      </span>
    </Link>
  );
}

function StayCard({ stay }) {
  if (!stay) return null;
  return (
    <section className="hh-res-card h-100">
      <div className="hh-res-card-head">
        <h2>Your room</h2>
        <Link to="/resident/stay" className="hh-link">Details</Link>
      </div>
      <dl className="hh-res-dl">
        <div><dt>Hostel</dt><dd>{stay.hostelName || '—'}</dd></div>
        {stay.buildingName && <div><dt>Building</dt><dd>{stay.buildingName}</dd></div>}
        {stay.floorName && <div><dt>Floor</dt><dd>{stay.floorName}</dd></div>}
        <div><dt>Room</dt><dd>{stay.roomNumber || '—'}{stay.bedLabel ? ` · Bed ${stay.bedLabel}` : ''}</dd></div>
        <div><dt>Monthly rent</dt><dd>{money(stay.monthlyRent)}</dd></div>
        <div><dt>Staying since</dt><dd>{date(stay.admissionDate)}</dd></div>
      </dl>
    </section>
  );
}

function NoticesCard({ announcements }) {
  return (
    <section className="hh-res-card h-100">
      <div className="hh-res-card-head">
        <h2>Latest notices</h2>
        <Link to="/resident/notices" className="hh-link">See all</Link>
      </div>
      {announcements?.length ? announcements.slice(0, 4).map((a) => (
        <article key={a.id} className="hh-res-notice">
          <strong>{a.title}</strong>
          <time>{dateTime(a.createdAt)}</time>
          <p>{a.body}</p>
        </article>
      )) : (
        <div className="d-flex align-items-center gap-2 text-muted-hh small py-2">
          <Icon className="bi bi-megaphone" />
          Nothing from your hostel yet.
        </div>
      )}
    </section>
  );
}
