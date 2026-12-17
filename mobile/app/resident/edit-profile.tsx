import { GENDERS } from '@hostelhub/shared/constants';
import { check, EMAIL, OPT_PHONE } from '@hostelhub/shared/validation';
import { router } from 'expo-router';
import { Fragment, useState } from 'react';
import { api, errorMessage, fieldErrors } from '../../src/api';
import { today } from '../../src/format';
import { useLoad } from '../../src/hooks';
import { OccupationField, SameAsEmergencyCheck, useSameAsEmergency } from '../../src/resident';
import { Async, Button, Choice, DateField, Field, Note, notify, Screen } from '../../src/ui';

type Key = 'email' | 'alternateMobile' | 'dateOfBirth' | 'gender' | 'occupation' | 'address'
  | 'emergencyContactName' | 'emergencyContactPhone' | 'guardianName' | 'guardianPhone' | 'guardianRelation';

const fields: { key: Key; label: string; max: number; phone?: boolean; multiline?: boolean }[] = [
  { key: 'email', label: 'Email', max: 150 },
  { key: 'alternateMobile', label: 'Other mobile', max: 15, phone: true },
  { key: 'occupation', label: 'Occupation', max: 100 },
  { key: 'address', label: 'Home address', max: 500, multiline: true },
  { key: 'emergencyContactName', label: 'Emergency contact name', max: 150 },
  { key: 'emergencyContactPhone', label: 'Emergency contact phone', max: 15, phone: true },
  { key: 'guardianName', label: 'Guardian name', max: 150 },
  { key: 'guardianPhone', label: 'Guardian phone', max: 15, phone: true },
  { key: 'guardianRelation', label: 'Relation', max: 40 },
];

function Form({ profile }: { profile: any }) {
  const [values, setValues] = useState<Record<Key, string>>(() => Object.fromEntries(
    [...fields.map((f) => f.key), 'dateOfBirth', 'gender'].map((k) => [k, profile[k] || ''])) as Record<Key, string>);
  const [errors, setErrors] = useState<Partial<Record<Key, string>>>({});
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const set = (key: Key) => (v: string) => setValues((current) => ({ ...current, [key]: v }));
  const guardian = useSameAsEmergency(values, setValues);
  const shown = guardian.apply(values);

  const submit = async () => {
    const found: Partial<Record<Key, string>> = {};
    fields.forEach((f) => {
      const message = check(shown[f.key], { pattern: f.phone ? OPT_PHONE : f.key === 'email' ? EMAIL : undefined });
      if (message) found[f.key] = message;
    });
    setErrors(found);
    if (Object.keys(found).length) return;
    setBusy(true);
    setError('');
    try {
      await api.residentPortalApi.updateProfile({ ...shown, dateOfBirth: shown.dateOfBirth || null });
      router.back();
      notify('Your details are saved.');
    } catch (e) {
      setErrors(fieldErrors(e));
      setError(errorMessage(e));
      setBusy(false);
    }
  };

  return (
    <>
      {!!error && <Note kind="danger">{error}</Note>}
      <DateField label="Date of birth" value={values.dateOfBirth} onChange={set('dateOfBirth')} minimum="1920-01-01"
        error={errors.dateOfBirth || (values.dateOfBirth >= today() ? 'Choose a date in the past' : null)} />
      <Choice label="Gender" options={GENDERS} value={values.gender} onChange={set('gender')} />
      {fields.map((f) => (f.key === 'occupation'
        ? <OccupationField key={f.key} value={values.occupation} onChange={set('occupation')} error={errors.occupation} />
        : (
          <Fragment key={f.key}>
            {f.key === 'guardianName' && <SameAsEmergencyCheck same={guardian.same} toggle={guardian.toggle} />}
            <Field label={f.label} value={shown[f.key]} onChangeText={set(f.key)} maxLength={f.max}
              error={errors[f.key]} multiline={f.multiline}
              editable={!(guardian.same && (f.key === 'guardianName' || f.key === 'guardianPhone'))}
              keyboardType={f.phone ? 'phone-pad' : f.key === 'email' ? 'email-address' : 'default'}
              autoCapitalize={f.key === 'email' ? 'none' : 'sentences'} />
          </Fragment>
        )))}
      <Button title="Save details" loading={busy} onPress={submit} />
    </>
  );
}

export default function EditProfile() {
  const state = useLoad<any>(() => api.residentPortalApi.profile());
  return (
    <Screen>
      <Async state={state}>{(profile) => <Form profile={profile} />}</Async>
    </Screen>
  );
}
