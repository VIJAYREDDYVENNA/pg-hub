import { useState } from 'react';
import useApi from '../../hooks/useApi';
import useAutoRefresh from '../../hooks/useAutoRefresh';
import { residentPortalApi } from '../../services/endpoints';
import { AsyncContent, EmptyState } from '../../components/common/States';
import ResidentPageHeader from '../../components/resident/ResidentPageHeader';
import PayPanel, { ModeNotice } from '../../components/payments/PayPanel';
import ScreenshotPay from '../../components/payments/ScreenshotPay';
import StatusBadge from '../../components/common/StatusBadge';
import Modal from '../../components/common/Modal';
import Icon from '../../components/common/Icon';
import { useToast } from '../../context/ToastContext';
import { useAuth } from '../../context/AuthContext';
import { downloadFile } from '../../services/apiClient';
import { date, money } from '../../utils/format';

const sum = (rows, pick) => (rows || []).reduce((total, row) => total + (Number(pick(row)) || 0), 0);

/** Bills and payment history, with the same checkout panel staff and pay links use. */
export default function ResidentPaymentsPage() {
  const { user } = useAuth();
  const { notify } = useToast();
  const [paying, setPaying] = useState(null);
  const [way, setWay] = useState('online');

  const invoices = useApi(() => residentPortalApi.invoices(), []);
  const payments = useApi(() => residentPortalApi.payments(), []);
  const gateway = useApi(() => residentPortalApi.paymentConfig().catch(() => null), []);

  const proofs = useApi(() => residentPortalApi.proofs().catch(() => []), []);
  useAutoRefresh([invoices.reload, payments.reload, proofs.reload]);

  const onSent = () => {
    notify('Screenshot sent. The hostel will check it.', 'success');
    proofs.reload();
  };

  const onPaid = () => {
    setPaying(null);
    notify('Payment received. Thank you!', 'success');
    invoices.reload();
    payments.reload();
  };

  const receipt = (p) => downloadFile(residentPortalApi.receiptUrl(p.id), null,
    `receipt-${p.receiptNumber}.pdf`);

  const due = sum(invoices.data, (i) => i.balance);
  const unpaid = (invoices.data || []).filter((i) => Number(i.balance) > 0).length;
  const paid = sum(payments.data, (p) => p.amount);

  return (
    <>
      <ResidentPageHeader title="Rent & bills"
        subtitle="Everything you have been billed, and everything you have paid." />

      {/* The three numbers worth knowing, before the lists that explain them. */}
      <div className="hh-res-actions is-three mb-3">
        <Stat icon="bi-cash-coin" tone={due > 0 ? 'amber' : 'green'}
          label={due > 0 ? 'Outstanding' : 'Nothing due'} value={money(due)} />
        <Stat icon="bi-receipt" tone="blue" label="Unpaid bills" value={String(unpaid)} />
        <Stat icon="bi-check-circle" tone="green" label="Paid to date" value={money(paid)} />
      </div>

      <div className="row g-3">
        <div className="col-12 col-xl-7">
          <section className="hh-res-card h-100">
            <div className="hh-res-card-head"><h2>Bills</h2></div>
            <AsyncContent loading={invoices.loading} error={invoices.error} onRetry={invoices.reload}>
              {invoices.data?.length ? invoices.data.map((i) => {
                const owing = Number(i.balance) > 0;
                return (
                  <div key={i.id} className="hh-res-row">
                    <div className="d-flex align-items-center gap-3 min-w-0">
                      <span className="hh-res-chip-icon" data-tone={owing ? 'amber' : 'green'} aria-hidden="true">
                        <Icon className="bi bi-receipt" />
                      </span>
                      <div className="hh-res-row-main">
                        <strong>{i.invoiceNumber}</strong>
                        {(i.items || []).filter((l) => l.itemType !== 'RENT').map((l, n) => (
                          <span key={n} className="d-block">{l.description}: {money(l.amount)}</span>
                        ))}
                        <span>Due {date(i.dueDate)} · <StatusBadge value={i.status} />
                          {proofs.data?.find((p) => p.invoiceId === i.id)?.status === 'PENDING' && ' · screenshot sent'}
                        </span>
                      </div>
                    </div>
                    <div className="hh-res-row-side">
                      <div className="hh-res-row-amount">{money(i.balance)}</div>
                      {owing && !user?.readOnly && (
                        <button type="button" className="btn btn-sm btn-primary mt-1"
                          onClick={() => { setWay('online'); setPaying(i); }}>Pay</button>
                      )}
                    </div>
                  </div>
                );
              }) : <EmptyState icon="bi-receipt" title="No bills yet"
                message="Your rent bills will appear here." />}
            </AsyncContent>
          </section>
        </div>

        <div className="col-12 col-xl-5">
          <section className="hh-res-card h-100">
            <div className="hh-res-card-head"><h2>Payments you have made</h2></div>
            <AsyncContent loading={payments.loading} error={payments.error} onRetry={payments.reload}>
              {payments.data?.length ? payments.data.map((p) => (
                <div key={p.id} className="hh-res-row">
                  <div className="d-flex align-items-center gap-3 min-w-0">
                    <span className="hh-res-chip-icon" data-tone="green" aria-hidden="true">
                      <Icon className="bi bi-check-circle" />
                    </span>
                    <div className="hh-res-row-main">
                      <strong>{money(p.amount)}</strong>
                      <span>{date(p.paymentDate)} · {p.method}</span>
                    </div>
                  </div>
                  <button type="button" className="btn btn-sm btn-outline-secondary"
                    onClick={() => receipt(p)}>
                    <Icon className="bi bi-download me-1" />Receipt
                  </button>
                </div>
              )) : <EmptyState icon="bi-wallet2" title="No payments yet" />}
            </AsyncContent>
          </section>
        </div>
      </div>

      {paying && (
        <Modal show title={`Pay ${paying.invoiceNumber}`} onClose={() => setPaying(null)}>
          <div className="btn-group w-100 mb-3" role="group" aria-label="How to pay">
            {[['online', 'Pay online'], ['screenshot', 'Pay and upload screenshot']].map(([key, text]) => (
              <button key={key} type="button" aria-pressed={way === key}
                className={`btn btn-sm ${way === key ? 'btn-primary' : 'btn-outline-primary'}`}
                onClick={() => setWay(key)}>{text}</button>
            ))}
          </div>
          {way === 'online' ? (
            <>
              <ModeNotice gateway={gateway.data} className="mb-2" />
              <PayPanel api={residentPortalApi.forInvoice(paying.id)} balance={Number(paying.balance)}
                gateway={gateway.data} onPaid={onPaid} onChanged={invoices.reload} />
            </>
          ) : <ScreenshotPay invoice={paying} proofs={proofs.data} onSent={onSent} />}
        </Modal>
      )}
    </>
  );
}

function Stat({ icon, tone, label, value }) {
  return (
    <div className="hh-res-action is-static" role="group" aria-label={label}>
      <span className="hh-res-chip-icon" data-tone={tone} aria-hidden="true">
        <Icon className={`bi ${icon}`} />
      </span>
      <span className="hh-res-action-text">
        <strong>{value}</strong>
        <span>{label}</span>
      </span>
    </div>
  );
}
