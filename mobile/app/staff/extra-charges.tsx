import { chargeSchedule, CHARGE_FREQUENCIES, extraChargeError, monthChoices, monthStart } from '@hostelhub/shared/extraCharges';
import { useState } from 'react';
import { api, errorMessage } from '../../src/api';
import { useAuth } from '../../src/auth';
import { money } from '../../src/format';
import { useLoad } from '../../src/hooks';
import { Guard, useHostels } from '../../src/staff';
import { Async, Button, Card, Choice, confirm, Detail, Empty, failed, Field, Heading, Muted, Note, notify, Screen } from '../../src/ui';

/** Amounts added to every tenant of chosen hostels, and removing them again. */
export default function ExtraCharges() {
  const { can } = useAuth();
  const hostels = useHostels();
  const state = useLoad<any[]>(() => api.extraChargeApi.list());
  const [adding, setAdding] = useState(false);
  const [title, setTitle] = useState('');
  const [amount, setAmount] = useState('');
  const [left, setLeft] = useState<number[]>([]);
  const [frequency, setFrequency] = useState('ONE_TIME');
  const [startMonth, setStartMonth] = useState(monthStart());
  const [endMonth, setEndMonth] = useState('NONE');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const months = monthChoices();
  // Every hostel is included until it is switched off
  const hostelIds = (hostels.data || []).map((h: any) => h.id).filter((id: number) => !left.includes(id));

  const save = async () => {
    const form = { title, amount, hostelIds, frequency, startMonth,
      endMonth: frequency === 'MONTHLY' && endMonth !== 'NONE' ? endMonth : null };
    const problem = extraChargeError(form);
    if (problem) { setError(problem); return; }
    setBusy(true);
    setError(null);
    try {
      const made: any = await api.extraChargeApi.create({ ...form, title: title.trim(), amount: amount.trim() });
      notify('Extra charge added', made.tenantsBilled > 0
        ? `${made.tenantsBilled} tenant(s) billed.` : 'It goes on the bills of its first month.');
      setAdding(false);
      setTitle('');
      setAmount('');
      state.reload();
    } catch (e) {
      setError(errorMessage(e));
    } finally {
      setBusy(false);
    }
  };

  return (
    <Guard permission="PAYMENT_VIEW">
      <Screen refreshing={state.refreshing} onRefresh={state.reload}>
        {can('PAYMENT_ADJUST') && !adding && <Button title="Add extra charge" icon="add" onPress={() => setAdding(true)} />}
        {adding && (
          <Card>
            <Heading>New extra charge</Heading>
            {!!error && <Note kind="danger">{error}</Note>}
            <Field label="Title (shown to tenants)" value={title} onChangeText={setTitle} maxLength={100} />
            <Field label="Amount per tenant" value={amount} onChangeText={setAmount} keyboardType="decimal-pad" />
            <Muted>Hostels (tap to include or leave out)</Muted>
            {(hostels.data || []).map((h: any) => (
              <Button key={h.id} variant={left.includes(h.id) ? 'outline' : 'primary'}
                icon={left.includes(h.id) ? 'square-outline' : 'checkbox-outline'} title={h.name}
                onPress={() => setLeft(left.includes(h.id) ? left.filter((x) => x !== h.id) : [...left, h.id])} />
            ))}
            <Choice label="How often" options={CHARGE_FREQUENCIES} value={frequency} onChange={setFrequency} />
            <Choice label={frequency === 'MONTHLY' ? 'From' : 'Month'} options={months} value={startMonth} onChange={setStartMonth} />
            {frequency === 'MONTHLY' && (
              <Choice label="Until" value={endMonth} onChange={setEndMonth}
                options={[{ value: 'NONE', label: 'I remove it' }, ...months.filter((m) => m.value >= startMonth)]} />
            )}
            <Button title="Add to tenants" loading={busy} onPress={save} />
            <Button variant="link" title="Cancel" onPress={() => { setAdding(false); setError(null); }} />
          </Card>
        )}
        <Async state={state}>
          {(charges: any[]) => (!charges.length ? <Empty icon="receipt-outline" title="No extra charges" /> : (
            <>
              {charges.map((c) => (
                <Card key={c.id}>
                  <Heading>{c.title}</Heading>
                  <Detail label="Per tenant" value={money(c.amount)} />
                  <Detail label="Hostels" value={c.hostelNames.join(', ')} />
                  <Detail label="When" value={chargeSchedule(c)} />
                  <Detail label="Billed" value={`${money(c.totalBilled)} (${c.tenantsBilled} tenants)`} />
                  <Detail label="Status" value={c.status === 'ACTIVE' ? 'Active' : 'Removed'} />
                  {c.status === 'ACTIVE' && can('PAYMENT_ADJUST') && (
                    <Button variant="danger" title="Remove"
                      onPress={() => confirm('Remove this charge?', 'It stops being billed and comes off unpaid bills.', 'Remove',
                        () => api.extraChargeApi.remove(c.id).then(state.reload).catch(failed), true)} />
                  )}
                </Card>
              ))}
            </>
          ))}
        </Async>
      </Screen>
    </Guard>
  );
}
