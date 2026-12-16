import { GENDERS, ID_TYPES } from '@hostelhub/shared/constants';
import { check, EMAIL, OPT_PHONE, PHONE } from '@hostelhub/shared/validation';
import { router, useLocalSearchParams } from 'expo-router';
import { useEffect, useState } from 'react';
import { Switch, View } from 'react-native';
import { api } from '../../src/api';
import { useSubmit } from '../../src/form';
import { Guard, HostelPicker, useHostels } from '../../src/staff';
import { Body, Button, Choice, DateField, Field, Loading, Note, Screen } from '../../src/ui';

const FIELDS = ['fullName', 'mobile', 'alternateMobile', 'email', 'dateOfBirth', 'gender', 'occupation', 'address',
  'emergencyContactName', 'emergencyContactPhone', 'guardianName', 'guardianPhone', 'guardianRelation',
  'idDocumentType', 'idDocumentNumber', 'notes'];

export default function ResidentForm() {
  const { id } = useLocalSearchParams<{ id?: string }>();
  const hostels = useHostels();
  const [v, setV] = useState<Record<string, string>>({});
  const [hostelId, setHostelId] = useState(0);
  const [optIn, setOptIn] = useState(false);
  const [loaded, setLoaded] = useState(!id);
  const [errors, setErrors] = useState<Record<string, string | null>>({});
  const { busy, error, setError, run } = useSubmit();

  // Loaded once: reloading on focus would overwrite what has been typed.
  useEffect(() => {
    if (!id) return;
    api.residentApi.get(Number(id)).then((p: any) => {
      setV(Object.fromEntries(FIELDS.map((f) => [f, p[f] ?? ''])));
      setHostelId(p.hostelId);
      setOptIn(!!p.whatsappOptIn);
      setLoaded(true);
    }).catch((e: any) => setError(e?.response?.data?.message || 'Could not load the resident'));
  }, [id]);

  useEffect(() => {
    if (!id && !hostelId && hostels.data?.length) setHostelId(hostels.data[0].id);
  }, [hostels.data]);

  const input = (name: string, label: string, extra: object = {}) => (
    <Field label={label} value={v[name] || ''} error={errors[name]}
      onChangeText={(text) => setV((current) => ({ ...current, [name]: text }))} {...extra} />
  );

  const save = () => {
    const found = {
      fullName: check(v.fullName, { required: 'Enter the full name' }),
      mobile: check(v.mobile, { required: 'Enter the mobile number', pattern: PHONE }),
      alternateMobile: check(v.alternateMobile, { pattern: OPT_PHONE }),
      email: check(v.email, { pattern: EMAIL }),
      emergencyContactPhone: check(v.emergencyContactPhone, { pattern: OPT_PHONE }),
      guardianPhone: check(v.guardianPhone, { pattern: OPT_PHONE }),
    };
    setErrors(found);
    if (Object.values(found).some(Boolean) || !hostelId) {
      setError(!hostelId ? 'Select a hostel' : 'Check the highlighted fields.');
      return;
    }
    run(async () => {
      const body: any = { hostelId, whatsappOptIn: optIn };
      FIELDS.forEach((f) => { body[f] = (v[f] || '').trim() || null; });
      const saved: any = id ? await api.residentApi.update(Number(id), body) : await api.residentApi.create(body);
      router.dismissTo(`/staff/residents/${saved.id}`);
    });
  };

  return (
    <Guard permission="RESIDENT_MANAGE">
      <Screen>
        {!loaded ? (error ? <Note kind="danger">{error}</Note> : <Loading />) : (
          <>
            <HostelPicker hostels={hostels.data} value={hostelId} onChange={setHostelId} all={false} />
            {input('fullName', 'Full name')}
            {input('mobile', 'Mobile', { keyboardType: 'phone-pad' })}
            {input('alternateMobile', 'Alternate mobile', { keyboardType: 'phone-pad' })}
            {input('email', 'Email', { keyboardType: 'email-address', autoCapitalize: 'none' })}
            <DateField label="Date of birth" value={v.dateOfBirth || ''}
              onChange={(d) => setV((c) => ({ ...c, dateOfBirth: d }))} />
            <Choice label="Gender" options={GENDERS} value={v.gender || ''} onChange={(g) => setV((c) => ({ ...c, gender: g }))} />
            {input('occupation', 'Occupation')}
            {input('address', 'Permanent address', { multiline: true })}
            {input('emergencyContactName', 'Emergency contact name')}
            {input('emergencyContactPhone', 'Emergency contact phone', { keyboardType: 'phone-pad' })}
            {input('guardianName', 'Guardian name')}
            {input('guardianPhone', 'Guardian phone', { keyboardType: 'phone-pad' })}
            {input('guardianRelation', 'Guardian relation')}
            <Choice label="ID document" options={ID_TYPES} value={v.idDocumentType || ''}
              onChange={(t) => setV((c) => ({ ...c, idDocumentType: t }))} />
            {input('idDocumentNumber', 'Document number', { autoCapitalize: 'characters' })}
            {input('notes', 'Notes', { multiline: true })}
            <View style={{ flexDirection: 'row', gap: 12, alignItems: 'center' }}>
              <Switch value={optIn} onValueChange={setOptIn} accessibilityLabel="WhatsApp consent" />
              <View style={{ flex: 1 }}>
                <Body>The resident agrees to receive WhatsApp messages from the hostel (admission confirmation, rent reminders, receipts and announcements).</Body>
              </View>
            </View>
            {!!error && <Note kind="danger">{error}</Note>}
            <Button title={id ? 'Save changes' : 'Add resident'} loading={busy} onPress={save} />
          </>
        )}
      </Screen>
    </Guard>
  );
}
