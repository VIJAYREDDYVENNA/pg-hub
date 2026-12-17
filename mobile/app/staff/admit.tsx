import { BILLING_CYCLES } from '@hostelhub/shared/constants';
import { PAYMENT_METHODS } from '@hostelhub/shared/status';
import { check, MONEY_RULE } from '@hostelhub/shared/validation';
import { router, useLocalSearchParams } from 'expo-router';
import { useState } from 'react';
import { Switch, View } from 'react-native';
import { api } from '../../src/api';
import { useAuth } from '../../src/auth';
import { isoToday, useSubmit } from '../../src/form';
import { money } from '../../src/format';
import { useLoad } from '../../src/hooks';
import { Guard } from '../../src/staff';
import {
  Async, Body, Button, Choice, DateField, Empty, Field, Item, Muted, Note, notify, Screen,
} from '../../src/ui';

/** Opened from a resident (residentId) or from a free bed (bedId and hostelId). */
export default function Admit() {
  const params = useLocalSearchParams<{ residentId?: string; bedId?: string; hostelId?: string }>();
  const [chosen, setChosen] = useState(Number(params.residentId) || 0);
  return (
    <Guard permission="RESIDENT_MANAGE">
      <Screen>
        {chosen
          ? <Stay residentId={chosen} hostelId={Number(params.hostelId) || 0} bedId={Number(params.bedId) || 0} />
          : <ResidentPicker onChoose={setChosen} />}
      </Screen>
    </Guard>
  );
}

/** Registered residents, newest first: the people waiting for a bed. */
function ResidentPicker({ onChoose }: { onChoose: (id: number) => void }) {
  const [q, setQ] = useState('');
  const state = useLoad<any>(
    () => api.residentApi.list({ status: 'REGISTERED', q: q.trim() || undefined, size: 20, sort: 'createdAt,desc' }),
    [q]);
  return (
    <>
      <Field label="Search name or mobile" value={q} onChangeText={setQ} autoCorrect={false} />
      <Async state={state}>
        {(page) => (page.content.length
          ? page.content.map((r: any) => (
            <Item key={r.id} icon="person-outline" title={r.fullName} subtitle={`${r.mobile} · ${r.hostelName}`}
              onPress={() => onChoose(r.id)} />
          ))
          : <Empty icon="people-outline" title="Nobody is waiting for a bed"
              message="Only residents who are registered but not yet in a bed can be admitted." />)}
      </Async>
    </>
  );
}

function Stay({ residentId, hostelId, bedId }: { residentId: number; hostelId: number; bedId: number }) {
  const state = useLoad<any>(async () => {
    const resident: any = await api.residentApi.get(residentId);
    const rooms: any = await api.roomApi.list({ hostelId: hostelId || resident.hostelId, size: 200 });
    // Free beds plus reserved ones, so a guest who booked ahead can be admitted into their bed.
    const beds = rooms.content.flatMap((room: any) => (room.beds || [])
      .filter((b: any) => b.state === 'AVAILABLE' || (b.state === 'RESERVED' && !!b.reservation))
      .map((b: any) => ({
        id: b.id,
        label: `${room.roomNumber} / ${b.label}${b.reservation ? ` (reserved for ${b.reservation.guestName})` : ''}`,
        rent: b.rent ?? room.monthlyRentPerBed,
        deposit: room.securityDeposit,
        bookingId: b.reservation?.bookingId ?? null,
      })));
    return { resident, beds };
  }, [residentId, hostelId]);

  return (
    <Async state={state}>
      {({ resident, beds }) => (beds.length
        ? <StayForm resident={resident} beds={beds} initialBedId={bedId} />
        : <Empty icon="bed-outline" title="No vacant beds" message="Every bed in this hostel is taken." />)}
    </Async>
  );
}

function StayForm({ resident, beds, initialBedId }: { resident: any; beds: any[]; initialBedId: number }) {
  const { can } = useAuth();
  const initial = beds.find((b) => b.id === initialBedId);
  const rentOf = (bed: any) => (Number(bed?.rent) > 0 ? String(bed.rent) : '');
  const [bedId, setBedId] = useState<number>(initial?.id || 0);
  const [admissionDate, setDate] = useState(isoToday());
  const [checkoutDate, setCheckoutDate] = useState('');
  const [confirmed, setConfirmed] = useState(false);
  const [rent, setRent] = useState(rentOf(initial));
  const [deposit, setDeposit] = useState(String(initial?.deposit ?? ''));
  const [cycle, setCycle] = useState('MONTHLY');
  const [cycleMonths, setCycleMonths] = useState('2');
  const [notes, setNotes] = useState('');
  const [advance, setAdvance] = useState('');
  const [method, setMethod] = useState('CASH');
  const [reference, setReference] = useState('');
  const [whatsApp, setWhatsApp] = useState(true);
  const { busy, error, setError, run } = useSubmit();

  const choose = (id: number) => {
    const bed = beds.find((b) => b.id === id);
    setBedId(id);
    setRent(rentOf(bed));
    setDeposit(String(bed?.deposit ?? ''));
  };

  const submit = () => {
    const months = Number(cycleMonths);
    const invalid = (!bedId && 'Choose a bed') || check(rent, { required: 'Enter the rent', ...MONEY_RULE })
      || check(deposit, MONEY_RULE) || check(advance, MONEY_RULE)
      || (admissionDate > isoToday() && 'The admission date cannot be in the future')
      || (!!checkoutDate && checkoutDate <= admissionDate && 'The expected checkout date must be after the admission date')
      || (cycle === 'CUSTOM' && !(Number.isInteger(months) && months >= 1 && months <= 12) && 'Months per bill: 1 to 12');
    if (invalid) {
      setError(invalid);
      return;
    }
    run(async () => {
      await api.admissionApi.admit({
        residentId: resident.id, bedId, bookingId: beds.find((b) => b.id === bedId)?.bookingId ?? null,
        admissionDate, expectedCheckoutDate: checkoutDate || null, checkoutConfirmed: !!checkoutDate && confirmed,
        monthlyRent: Number(rent), securityDeposit: Number(deposit || 0), billingCycle: cycle,
        cycleMonths: cycle === 'CUSTOM' ? months : null, notes: notes.trim() || null,
        sendWhatsApp: !!resident.whatsappOptIn && whatsApp,
        advancePayment: Number(advance) > 0
          ? { amount: Number(advance), method, transactionReference: reference.trim() || null } : null,
      });
      router.back();
      notify('Resident admitted');
    });
  };

  return (
    <>
      <Muted>{resident.fullName} · {resident.hostelName}</Muted>
      <Choice label="Vacant bed (room / bed)" value={bedId} onChange={choose}
        options={beds.map((b: any) => ({ value: b.id, label: `${b.label} · ${money(b.rent)}` }))} />
      <DateField label="Admission date" value={admissionDate} onChange={setDate} />
      <DateField label="Expected checkout (optional)" value={checkoutDate} onChange={setCheckoutDate} minimum={admissionDate} />
      {!!checkoutDate && (
        <>
          <View style={{ flexDirection: 'row', gap: 12, alignItems: 'center' }}>
            <Switch value={confirmed} onValueChange={setConfirmed} accessibilityLabel="Checkout date confirmed" />
            <Body>The resident has confirmed this date</Body>
          </View>
          <Button variant="link" title="Clear checkout date" onPress={() => { setCheckoutDate(''); setConfirmed(false); }} />
        </>
      )}
      <Field label="Monthly rent (₹)" value={rent} onChangeText={setRent} keyboardType="decimal-pad" />
      <Field label="Security deposit (₹)" value={deposit} onChangeText={setDeposit} keyboardType="decimal-pad" />
      <Choice label="Billing cycle" options={BILLING_CYCLES} value={cycle} onChange={setCycle} />
      {cycle === 'CUSTOM' && (
        <Field label="Months per bill" value={cycleMonths} onChangeText={setCycleMonths} keyboardType="number-pad" />
      )}
      <Field label="Notes (optional)" value={notes} onChangeText={setNotes} maxLength={1000} />
      {can('PAYMENT_COLLECT') && (
        <>
          <Field label="Advance collected now (₹, optional)" value={advance} onChangeText={setAdvance} keyboardType="decimal-pad" />
          {Number(advance) > 0 && (
            <>
              <Choice label="Paid by" options={PAYMENT_METHODS} value={method} onChange={setMethod} />
              <Field label="Reference (optional)" value={reference} onChangeText={setReference} maxLength={100} />
            </>
          )}
        </>
      )}
      {resident.whatsappOptIn && (
        <View style={{ flexDirection: 'row', gap: 12, alignItems: 'center' }}>
          <Switch value={whatsApp} onValueChange={setWhatsApp} accessibilityLabel="Send WhatsApp confirmation" />
          <Body>Send a WhatsApp confirmation</Body>
        </View>
      )}
      {!!error && <Note kind="danger">{error}</Note>}
      <Button title="Admit resident" loading={busy} onPress={submit} />
    </>
  );
}
