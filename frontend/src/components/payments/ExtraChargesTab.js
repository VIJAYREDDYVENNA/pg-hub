import { chargeSchedule, CHARGE_FREQUENCIES, extraChargeError, monthChoices, monthStart } from '@hostelhub/shared/extraCharges';
import { useState } from 'react';
import ConfirmDialog from '../common/ConfirmDialog';
import DataTable, { RowAction, RowActions } from '../common/DataTable';
import Modal from '../common/Modal';
import { EmptyState, ErrorState, LoadingState } from '../common/States';
import Icon from '../common/Icon';
import { useAuth } from '../../context/AuthContext';
import { useHostels } from '../../context/HostelContext';
import { useToast } from '../../context/ToastContext';
import useApi from '../../hooks/useApi';
import { errorMessage } from '../../services/apiClient';
import { extraChargeApi } from '../../services/endpoints';
import { money } from '../../utils/format';

const blank = () => ({ title: '', amount: '', hostelIds: [], frequency: 'ONE_TIME', startMonth: monthStart(), endMonth: '' });

function AddCharge({ hostels, onClose, onSaved }) {
  const { notify } = useToast();
  const [form, setForm] = useState(() => ({ ...blank(), hostelIds: hostels.map((h) => h.id) }));
  const [error, setError] = useState(null);
  const [busy, setBusy] = useState(false);
  const set = (changes) => { setForm((f) => ({ ...f, ...changes })); setError(null); };
  const months = monthChoices();

  const save = async (e) => {
    e.preventDefault();
    const problem = extraChargeError(form);
    if (problem) { setError(problem); return; }
    setBusy(true);
    try {
      const made = await extraChargeApi.create({
        ...form, title: form.title.trim(), amount: form.amount.trim(),
        endMonth: form.frequency === 'MONTHLY' && form.endMonth ? form.endMonth : null,
      });
      notify(made.tenantsBilled > 0
        ? `${made.title} added to ${made.tenantsBilled} tenant${made.tenantsBilled === 1 ? '' : 's'}.`
        : `${made.title} saved. It goes on the bills of its first month.`);
      onSaved();
    } catch (err) {
      setError(errorMessage(err));
      setBusy(false);
    }
  };

  return (
    <Modal show persistent title="Add extra charge" onClose={onClose}
      footer={<>
        <button type="button" className="btn btn-light" onClick={onClose}>Cancel</button>
        <button type="submit" form="extra-charge-form" className="btn btn-primary" disabled={busy}>Add to tenants</button>
      </>}>
      <form id="extra-charge-form" onSubmit={save} noValidate>
        {error && <div className="alert alert-danger py-2" role="alert">{error}</div>}
        <div className="mb-3">
          <label className="form-label" htmlFor="ec-title">Title (shown to tenants)</label>
          <input id="ec-title" className="form-control" maxLength={100} value={form.title} placeholder="Electricity, maintenance, festival…"
            onChange={(e) => set({ title: e.target.value })} />
        </div>
        <div className="mb-3">
          <label className="form-label" htmlFor="ec-amount">Amount per tenant (₹)</label>
          <input id="ec-amount" className="form-control" inputMode="decimal" value={form.amount} onChange={(e) => set({ amount: e.target.value })} />
        </div>
        <fieldset className="mb-3">
          <legend className="form-label fs-6">Hostels</legend>
          {hostels.map((h) => (
            <div className="form-check" key={h.id}>
              <input className="form-check-input" type="checkbox" id={`ec-h${h.id}`} checked={form.hostelIds.includes(h.id)}
                onChange={(e) => set({ hostelIds: e.target.checked ? [...form.hostelIds, h.id] : form.hostelIds.filter((x) => x !== h.id) })} />
              <label className="form-check-label" htmlFor={`ec-h${h.id}`}>{h.name}</label>
            </div>
          ))}
        </fieldset>
        <div className="row g-2">
          <div className="col-sm-4">
            <label className="form-label" htmlFor="ec-frequency">How often</label>
            <select id="ec-frequency" className="form-select" value={form.frequency} onChange={(e) => set({ frequency: e.target.value })}>
              {CHARGE_FREQUENCIES.map((f) => <option key={f.value} value={f.value}>{f.label}</option>)}
            </select>
          </div>
          <div className="col-sm-4">
            <label className="form-label" htmlFor="ec-start">{form.frequency === 'MONTHLY' ? 'From' : 'Month'}</label>
            <select id="ec-start" className="form-select" value={form.startMonth} onChange={(e) => set({ startMonth: e.target.value })}>
              {months.map((m) => <option key={m.value} value={m.value}>{m.label}</option>)}
            </select>
          </div>
          {form.frequency === 'MONTHLY' && (
            <div className="col-sm-4">
              <label className="form-label" htmlFor="ec-end">Until</label>
              <select id="ec-end" className="form-select" value={form.endMonth} onChange={(e) => set({ endMonth: e.target.value })}>
                <option value="">I remove it</option>
                {months.filter((m) => m.value >= form.startMonth).map((m) => <option key={m.value} value={m.value}>{m.label}</option>)}
              </select>
            </div>
          )}
        </div>
        <div className="form-text mt-2">
          {form.startMonth === monthStart()
            ? 'Added now to every staying tenant: on their unpaid bill, or as a separate bill if this month is already paid or late.'
            : 'Added to every tenant’s rent bill when that month is billed.'}
        </div>
      </form>
    </Modal>
  );
}

/** Amounts added to every tenant of chosen hostels, and removing them again. */
export default function ExtraChargesTab({ hostelId, refreshKey, onChanged }) {
  const { can } = useAuth();
  const { hostels } = useHostels();
  const { notify } = useToast();
  const [adding, setAdding] = useState(false);
  const [removing, setRemoving] = useState(null);
  const { data, loading, error, reload } = useApi(() => extraChargeApi.list(hostelId), [hostelId, refreshKey]);
  const manage = can('PAYMENT_ADJUST');

  const remove = async () => {
    try {
      await extraChargeApi.remove(removing.id);
      notify(`${removing.title} removed.`);
      reload();
      onChanged?.();
    } catch (e) {
      notify(errorMessage(e), 'danger');
    }
    setRemoving(null);
  };

  const columns = [
    { key: 'title', label: 'Title', required: true, render: (c) => <span className="hh-cell-primary">{c.title}</span> },
    { key: 'amount', label: 'Per tenant', align: 'end', sortValue: (c) => Number(c.amount), render: (c) => money(c.amount) },
    { key: 'hostels', label: 'Hostels', render: (c) => c.hostelNames.join(', ') },
    { key: 'schedule', label: 'When', render: (c) => chargeSchedule(c) },
    { key: 'billed', label: 'Billed', align: 'end', render: (c) => `${money(c.totalBilled)} · ${c.tenantsBilled} tenant${c.tenantsBilled === 1 ? '' : 's'}` },
    { key: 'status', label: 'Status', align: 'center', render: (c) => (
      <span className={`hh-badge ${c.status === 'ACTIVE' ? 'hh-badge-success' : 'hh-badge-secondary'}`}>{c.status === 'ACTIVE' ? 'Active' : 'Removed'}</span>
    ) },
    ...(manage ? [{ key: 'actions', label: 'Actions', align: 'center', sortable: false, required: true, render: (c) => (
      <RowActions>{c.status === 'ACTIVE' && <RowAction variant="delete" label={`Remove ${c.title}`} onClick={() => setRemoving(c)} />}</RowActions>
    ) }] : []),
  ];

  if (error) return <ErrorState error={error} onRetry={reload} />;
  return (
    <>
      {manage && (
        <div className="d-flex justify-content-end mb-2">
          <button type="button" className="btn btn-primary" onClick={() => setAdding(true)}><Icon className="bi bi-plus-lg me-1" />Add extra charge</button>
        </div>
      )}
      <DataTable tableId="extra-charges" columns={columns} rows={data || []} serial
        empty={loading && !data ? <LoadingState /> : <EmptyState icon="bi-receipt" title="No extra charges" message="Add an amount that every tenant should pay." />} />
      {adding && <AddCharge hostels={hostels} onClose={() => setAdding(false)} onSaved={() => { setAdding(false); reload(); onChanged?.(); }} />}
      <ConfirmDialog show={!!removing} title="Remove extra charge" confirmLabel="Remove" variant="danger"
        message={removing && `Remove ${removing.title}? It stops being billed and comes off unpaid bills. Bills with a payment on them stay as they are.`}
        onConfirm={remove} onClose={() => setRemoving(null)} />
    </>
  );
}
