import { PAYMENT_METHODS } from '@hostelhub/shared/status';
import { check, MONEY_RULE } from '@hostelhub/shared/validation';
import { router, useLocalSearchParams } from 'expo-router';
import { useRef, useState } from 'react';
import { api } from '../../src/api';
import { isoToday, newRequestKey, useSubmit } from '../../src/form';
import { money } from '../../src/format';
import { useLoad } from '../../src/hooks';
import { Guard } from '../../src/staff';
import { Async, Button, Choice, confirm, DateField, Field, Muted, Note, Screen } from '../../src/ui';

export default function Collect() {
  const params = useLocalSearchParams<{ residentId: string; invoiceId?: string; amount?: string }>();
  const state = useLoad<any>(() => api.residentApi.get(Number(params.residentId)), [params.residentId]);
  const [amount, setAmount] = useState(params.amount || '');
  const [paymentDate, setDate] = useState(isoToday());
  const [method, setMethod] = useState('CASH');
  const [reference, setReference] = useState('');
  const [notes, setNotes] = useState('');
  const { busy, error, setError, run } = useSubmit();
  // One key per form: a retry after a lost connection returns the first receipt.
  const key = useRef(newRequestKey());

  const save = (name: string) => {
    const invalid = check(amount, { required: 'Enter the amount', ...MONEY_RULE }) || (!(Number(amount) > 0) && 'Enter the amount');
    if (invalid) {
      setError(invalid);
      return;
    }
    confirm('Record this payment?', `${money(amount)} from ${name}.`, 'Record', () => run(async () => {
      const paid: any = await api.paymentApi.collect({
        residentId: Number(params.residentId), amount: Number(amount), paymentDate, method,
        transactionReference: reference.trim() || null, notes: notes.trim() || null, idempotencyKey: key.current,
        // Without allocations the server settles the oldest bills first
        allocations: params.invoiceId && Number(amount) <= Number(params.amount)
          ? [{ invoiceId: Number(params.invoiceId), amount: Number(amount) }] : undefined,
      });
      router.replace(`/staff/payment/${paid.id}`);
    }));
  };

  return (
    <Guard permission="PAYMENT_COLLECT">
      <Screen>
        <Async state={state}>
          {(r) => (
            <>
              <Muted>{r.fullName} · outstanding {money(r.balance?.outstanding)}</Muted>
              <Field label="Amount (₹)" value={amount} onChangeText={setAmount} keyboardType="decimal-pad" />
              <DateField label="Payment date" value={paymentDate} onChange={setDate} />
              <Choice label="Paid by" options={PAYMENT_METHODS} value={method} onChange={setMethod} />
              <Field label="Transaction reference (optional)" value={reference} onChangeText={setReference} />
              <Field label="Notes (optional)" value={notes} onChangeText={setNotes} multiline />
              {!!error && <Note kind="danger">{error}</Note>}
              <Button title="Record payment" loading={busy} onPress={() => save(r.fullName)} />
            </>
          )}
        </Async>
      </Screen>
    </Guard>
  );
}
