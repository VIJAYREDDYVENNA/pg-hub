import { OCCUPATIONS } from '@hostelhub/shared/constants';
import { isGuardianSame } from '@hostelhub/shared/residents';
import { useEffect, useState } from 'react';
import { Switch, View } from 'react-native';
import { Body, Choice, Field } from './ui';

const OTHER = '__other__';
const OCCUPATION_OPTIONS = [
  { value: '', label: 'Not specified' },
  ...OCCUPATIONS.map((o) => ({ value: o, label: o })),
  { value: OTHER, label: 'Other…' },
];

/** A pick list that still takes anything: what is stored stays plain text. */
export function OccupationField({ value, onChange, error }: {
  value: string; onChange: (v: string) => void; error?: string | null;
}) {
  const listed = OCCUPATIONS.includes(value);
  const [typing, setTyping] = useState(!!value && !listed);
  // A saved value can arrive after the first render.
  useEffect(() => { if (value && !listed) setTyping(true); }, [value, listed]);
  return (
    <>
      <Choice label="Occupation" options={OCCUPATION_OPTIONS} value={typing ? OTHER : value}
        onChange={(next) => { setTyping(next === OTHER); onChange(next === OTHER ? '' : next); }} />
      {typing && (
        <Field label="Occupation, typed in" value={value} onChangeText={onChange} maxLength={100} error={error} />
      )}
    </>
  );
}

/**
 * Keeps the guardian equal to the emergency contact while the box is ticked. `apply` gives the values
 * to show and to save; unticking leaves the copied details in place and editable.
 */
export function useSameAsEmergency<T extends Record<string, string>>(
  values: T, setValues: (update: (current: T) => T) => void,
) {
  // Unknown until there is something to compare: a saved resident can arrive after the first render.
  const [same, setSame] = useState<boolean | null>(null);
  useEffect(() => {
    if (same !== null) return;
    if (!values.emergencyContactName && !values.emergencyContactPhone && !values.guardianName && !values.guardianPhone) return;
    setSame(isGuardianSame(values));
  }, [values, same]);

  const apply = (v: T): T => (same
    ? { ...v, guardianName: v.emergencyContactName || '', guardianPhone: v.emergencyContactPhone || '' }
    : v);
  const toggle = (next: boolean) => {
    if (!next) setValues(apply);
    setSame(next);
  };
  return { same: !!same, toggle, apply };
}

export function SameAsEmergencyCheck({ same, toggle }: { same: boolean; toggle: (next: boolean) => void }) {
  return (
    <View style={{ flexDirection: 'row', gap: 12, alignItems: 'center' }}>
      <Switch value={same} onValueChange={toggle} accessibilityLabel="Guardian is the same as the emergency contact" />
      <View style={{ flex: 1 }}><Body>Guardian is the same person as the emergency contact</Body></View>
    </View>
  );
}
