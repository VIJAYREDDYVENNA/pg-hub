import { ENQUIRY_STATUS } from '@hostelhub/shared/status';
import { check, EMAIL, PHONE } from '@hostelhub/shared/validation';
import { router, useLocalSearchParams } from 'expo-router';
import { useEffect, useState } from 'react';
import { api } from '../../../src/api';
import { useAuth } from '../../../src/auth';
import { useSubmit } from '../../../src/form';
import { Guard, HostelPicker, useHostels } from '../../../src/staff';
import { Button, Choice, confirm, DateField, Field, Note, Screen } from '../../../src/ui';

// Reservations and conversion set these two themselves
const STATUSES = Object.entries(ENQUIRY_STATUS).filter(([k]) => !['BOOKED', 'CONVERTED'].includes(k))
  .map(([value, meta]: [string, any]) => ({ value, label: meta.label }));

export default function EnquiryForm() {
  const { id } = useLocalSearchParams<{ id?: string }>();
  const hostels = useHostels();
  const { can } = useAuth();
  const [v, setV] = useState<any>({ status: 'NEW' });
  const { busy, error, setError, run } = useSubmit();
  const set = (name: string) => (value: any) => setV((c: any) => ({ ...c, [name]: value }));

  useEffect(() => {
    if (id) api.enquiryApi.get(Number(id)).then(setV).catch(() => setError('Could not load the enquiry'));
  }, [id]);

  const save = () => {
    const invalid = check(v.fullName, { required: 'Enter the name' })
      || check(v.mobile, { required: 'Enter the mobile number', pattern: PHONE }) || check(v.email, { pattern: EMAIL });
    if (invalid) {
      setError(invalid);
      return;
    }
    run(async () => {
      const body = { ...v, hostelId: v.hostelId || null, email: v.email || null, notes: v.notes || null };
      if (id) await api.enquiryApi.update(Number(id), body);
      else await api.enquiryApi.create(body);
      router.back();
    });
  };

  const convert = () => {
    const hostelId = v.hostelId || hostels.data?.[0]?.id;
    confirm('Make this a resident?', 'A resident record is created from the enquiry.', 'Create', () => run(async () => {
      const result: any = await api.enquiryApi.convert(Number(id), hostelId);
      router.replace(`/staff/residents/${result.residentId}`);
    }));
  };

  return (
    <Guard permission="ENQUIRY_MANAGE">
      <Screen>
        <HostelPicker hostels={hostels.data} value={v.hostelId || 0} onChange={set('hostelId')} />
        <Field label="Name" value={v.fullName || ''} onChangeText={set('fullName')} />
        <Field label="Mobile" value={v.mobile || ''} onChangeText={set('mobile')} keyboardType="phone-pad" />
        <Field label="Email" value={v.email || ''} onChangeText={set('email')} keyboardType="email-address" autoCapitalize="none" />
        <DateField label="Expected admission date" value={v.expectedAdmissionDate || ''} onChange={set('expectedAdmissionDate')} />
        <DateField label="Next follow-up" value={v.nextFollowUpDate || ''} onChange={set('nextFollowUpDate')} />
        {STATUSES.some((s) => s.value === v.status) && <Choice label="Status" options={STATUSES} value={v.status} onChange={set('status')} />}
        <Field label="Notes" value={v.notes || ''} onChangeText={set('notes')} multiline />
        {!!error && <Note kind="danger">{error}</Note>}
        <Button title="Save" loading={busy} onPress={save} />
        {!!id && !v.convertedResidentId && can('RESIDENT_MANAGE') && (
          <Button variant="outline" title="Convert to resident" icon="person-add-outline" onPress={convert} />
        )}
      </Screen>
    </Guard>
  );
}
