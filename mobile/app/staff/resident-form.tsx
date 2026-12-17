import { GENDERS, ID_TYPES } from '@hostelhub/shared/constants';
import { check, EMAIL, MONEY_RULE, OPT_PHONE, PHONE } from '@hostelhub/shared/validation';
import { searchRooms, vacantRooms } from '@hostelhub/shared/vacancies';
import { router, useLocalSearchParams } from 'expo-router';
import { useEffect, useState } from 'react';
import { Switch, View } from 'react-native';
import { api } from '../../src/api';
import { useAuth } from '../../src/auth';
import { pickUpload, type Upload } from '../../src/files';
import { isoToday, useSubmit } from '../../src/form';
import { useLoad } from '../../src/hooks';
import { OccupationField, SameAsEmergencyCheck, useSameAsEmergency } from '../../src/resident';
import { Guard, HostelPicker, useHostels } from '../../src/staff';
import { Body, Button, Card, Choice, DateField, failed, Field, Heading, Loading, Muted, Note, notify, Screen } from '../../src/ui';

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
  const guardian = useSameAsEmergency(v, setV);
  const shown = guardian.apply(v);
  // An ID scan is held until the resident is saved, then uploaded.
  const [scan, setScan] = useState<Upload | null>(null);
  const { can } = useAuth();
  const assigning = !id && can('RESIDENT_MANAGE');
  const [bedId, setBedId] = useState(0);
  const [rent, setRent] = useState('');
  const [deposit, setDeposit] = useState('');
  const vacancies = useLoad<any[]>(async () => {
    if (!assigning || !hostelId) return [];
    const page: any = await api.roomApi.list({ hostelId, size: 200 });
    return vacantRooms(page.content);
  }, [hostelId, assigning]);
  const vacant = vacancies.data || [];
  const [bedSearch, setBedSearch] = useState('');
  const rooms = searchRooms(vacant, bedSearch);
  // A bed belongs to one hostel: changing hostel drops the choice.
  useEffect(() => { setBedId(0); setBedSearch(''); }, [hostelId]);

  const choose = (room: any, bed: any) => {
    setBedId(bed.id);
    setRent(bed.rent > 0 ? String(bed.rent) : '');
    setDeposit(String(room.deposit));
  };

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
    <Field label={label} value={shown[name] || ''} error={errors[name]}
      onChangeText={(text) => setV((current) => ({ ...current, [name]: text }))} {...extra} />
  );

  const save = () => {
    const found = {
      fullName: check(v.fullName, { required: 'Enter the full name' }),
      mobile: check(v.mobile, { required: 'Enter the mobile number', pattern: PHONE }),
      alternateMobile: check(v.alternateMobile, { pattern: OPT_PHONE }),
      email: check(v.email, { pattern: EMAIL }),
      emergencyContactPhone: check(v.emergencyContactPhone, { pattern: OPT_PHONE }),
      guardianPhone: check(shown.guardianPhone, { pattern: OPT_PHONE }),
    };
    setErrors(found);
    if (Object.values(found).some(Boolean) || !hostelId) {
      setError(!hostelId ? 'Select a hostel' : 'Check the highlighted fields.');
      return;
    }
    const moneyError = bedId ? check(rent, { required: 'Enter the rent', ...MONEY_RULE })
      || check(deposit, MONEY_RULE) || (Number(rent) > 0 ? null : 'Enter the monthly rent') : null;
    if (moneyError) {
      setError(moneyError);
      return;
    }
    run(async () => {
      const body: any = { hostelId, whatsappOptIn: optIn };
      FIELDS.forEach((f) => { body[f] = (shown[f] || '').trim() || null; });
      const saved: any = id ? await api.residentApi.update(Number(id), body) : await api.residentApi.create(body);
      if (scan) {
        try {
          await api.residentApi.uploadDocument(saved.id, scan, 'ID_PROOF');
        } catch (e: any) {
          notify('ID scan not uploaded', e?.response?.data?.message || 'Add it again by editing the resident.');
        }
      }
      if (assigning && bedId) {
        try {
          await api.admissionApi.admit({
            residentId: saved.id, bedId, admissionDate: isoToday(), monthlyRent: Number(rent),
            securityDeposit: Number(deposit || 0), billingCycle: 'MONTHLY', sendWhatsApp: optIn,
          });
        } catch (e: any) {
          // The resident is saved; only the bed was not assigned.
          notify('Added without a bed', e?.response?.data?.message || 'The bed could not be assigned.');
        }
      }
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
            {assigning && (
              <Card>
                <Heading>Room and bed</Heading>
                <Field label="Search room, floor or type" value={bedSearch} onChangeText={setBedSearch} autoCapitalize="none" />
                {vacancies.loading && <Muted>Loading vacant beds…</Muted>}
                {!vacancies.loading && !vacant.length && <Note kind="warning">There is no vacant bed in this hostel.</Note>}
                {!!vacant.length && !rooms.length && <Muted>No vacant bed matches “{bedSearch.trim()}”.</Muted>}
                {rooms.map((room: any) => (
                  <Choice key={room.id} label={`${room.title} · ${room.where} · ${room.roomType}`} value={bedId}
                    options={room.beds.map((b: any) => ({ value: b.id, label: `Bed ${b.label}` }))}
                    onChange={(value) => choose(room, room.beds.find((b: any) => b.id === value))} />
                ))}
                {!!bedId && (
                  <>
                    <Field label="Monthly rent (₹)" value={rent} onChangeText={setRent} keyboardType="decimal-pad" />
                    <Field label="Security deposit (₹)" value={deposit} onChangeText={setDeposit} keyboardType="decimal-pad" />
                    <Button variant="link" title="Assign a bed later" onPress={() => setBedId(0)} />
                  </>
                )}
              </Card>
            )}
            {input('mobile', 'Mobile', { keyboardType: 'phone-pad' })}
            {input('alternateMobile', 'Alternate mobile', { keyboardType: 'phone-pad' })}
            {input('email', 'Email', { keyboardType: 'email-address', autoCapitalize: 'none' })}
            <DateField label="Date of birth" value={v.dateOfBirth || ''}
              onChange={(d) => setV((c) => ({ ...c, dateOfBirth: d }))} />
            <Choice label="Gender" options={GENDERS} value={v.gender || ''} onChange={(g) => setV((c) => ({ ...c, gender: g }))} />
            <OccupationField value={v.occupation || ''} onChange={(o) => setV((c) => ({ ...c, occupation: o }))} />
            {input('address', 'Permanent address', { multiline: true })}
            {input('emergencyContactName', 'Emergency contact name')}
            {input('emergencyContactPhone', 'Emergency contact phone', { keyboardType: 'phone-pad' })}
            <SameAsEmergencyCheck same={guardian.same} toggle={guardian.toggle} />
            {input('guardianName', 'Guardian name', { editable: !guardian.same })}
            {input('guardianPhone', 'Guardian phone', { keyboardType: 'phone-pad', editable: !guardian.same })}
            {input('guardianRelation', 'Guardian relation')}
            <Choice label="ID document" options={ID_TYPES} value={v.idDocumentType || ''}
              onChange={(t) => setV((c) => ({ ...c, idDocumentType: t }))} />
            {input('idDocumentNumber', 'Document number', { autoCapitalize: 'characters' })}
            <Button variant="outline" icon="attach-outline" title={scan ? 'Change ID scan' : 'Attach ID scan (PDF or photo)'}
              onPress={() => pickUpload(true).then((file) => file && setScan(file)).catch(failed)} />
            {!!scan && <Muted>{scan.name} will be uploaded when you save.</Muted>}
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
