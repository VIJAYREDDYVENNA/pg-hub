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
import { Async, Body, Button, Choice, DateField, Empty, Field, Muted, Note, notify, Screen } from '../../src/ui';

export default function Admit() {
  const { residentId } = useLocalSearchParams<{ residentId: string }>();
  const { can } = useAuth();
  const state = useLoad<any>(async () => {
    const resident: any = await api.residentApi.get(Number(residentId));
    const rooms: any = await api.roomApi.list({ hostelId: resident.hostelId, size: 200 });
    const beds = rooms.content.flatMap((room: any) => (room.beds || [])
      .filter((b: any) => b.state === 'AVAILABLE')
      .map((b: any) => ({ id: b.id, label: `${room.roomNumber} / ${b.label}`, rent: b.rent ?? room.monthlyRentPerBed,
        deposit: room.securityDeposit })));
    return { resident, beds };
  }, [residentId]);

  const [bedId, setBedId] = useState(0);
  const [admissionDate, setDate] = useState(isoToday());
  const [rent, setRent] = useState('');
  const [deposit, setDeposit] = useState('');
  const [advance, setAdvance] = useState('');
  const [method, setMethod] = useState('CASH');
  const [whatsApp, setWhatsApp] = useState(true);
  const { busy, error, setError, run } = useSubmit();

  const choose = (beds: any[], id: number) => {
    const bed = beds.find((b) => b.id === id);
    setBedId(id);
    setRent(Number(bed?.rent) > 0 ? String(bed.rent) : '');
    setDeposit(String(bed?.deposit ?? ''));
  };

  const submit = (optIn: boolean) => {
    const invalid = (!bedId && 'Choose a bed') || check(rent, { required: 'Enter the rent', ...MONEY_RULE })
      || check(deposit, MONEY_RULE) || check(advance, MONEY_RULE);
    if (invalid) {
      setError(invalid);
      return;
    }
    run(async () => {
      await api.admissionApi.admit({
        residentId: Number(residentId), bedId, admissionDate, monthlyRent: Number(rent),
        securityDeposit: Number(deposit || 0), billingCycle: 'MONTHLY', sendWhatsApp: optIn && whatsApp,
        advancePayment: Number(advance) > 0 ? { amount: Number(advance), method } : null,
      });
      router.back();
      notify('Resident admitted');
    });
  };

  return (
    <Guard permission="RESIDENT_MANAGE">
      <Screen>
        <Async state={state}>
          {({ resident, beds }) => (!beds.length
            ? <Empty icon="bed-outline" title="No vacant beds" message={`Every bed in ${resident.hostelName} is taken.`} />
            : (
              <>
                <Muted>{resident.fullName} · {resident.hostelName}</Muted>
                <Choice label="Vacant bed (room / bed)" value={bedId} onChange={(id) => choose(beds, id)}
                  options={beds.map((b: any) => ({ value: b.id, label: `${b.label} · ${money(b.rent)}` }))} />
                <DateField label="Admission date" value={admissionDate} onChange={setDate} />
                <Field label="Monthly rent (₹)" value={rent} onChangeText={setRent} keyboardType="decimal-pad" />
                <Field label="Security deposit (₹)" value={deposit} onChangeText={setDeposit} keyboardType="decimal-pad" />
                {can('PAYMENT_COLLECT') && (
                  <>
                    <Field label="Advance collected now (₹, optional)" value={advance} onChangeText={setAdvance} keyboardType="decimal-pad" />
                    {Number(advance) > 0 && <Choice label="Paid by" options={PAYMENT_METHODS} value={method} onChange={setMethod} />}
                  </>
                )}
                {resident.whatsappOptIn && (
                  <View style={{ flexDirection: 'row', gap: 12, alignItems: 'center' }}>
                    <Switch value={whatsApp} onValueChange={setWhatsApp} accessibilityLabel="Send WhatsApp confirmation" />
                    <Body>Send a WhatsApp confirmation</Body>
                  </View>
                )}
                {!!error && <Note kind="danger">{error}</Note>}
                <Button title="Admit resident" loading={busy} onPress={() => submit(resident.whatsappOptIn)} />
              </>
            ))}
        </Async>
      </Screen>
    </Guard>
  );
}
