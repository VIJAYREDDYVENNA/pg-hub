import { View } from 'react-native';
import { api } from './api';
import { useLoad } from './hooks';
import { Button, Choice, Empty, Screen } from './ui';
import { ReactNode, useState } from 'react';
import { useAuth } from './auth';

export const useHostels = () => useLoad<any[]>(() => api.hostelApi.list());

/** "All hostels" plus one chip per hostel. Hidden when there is only one. 0 means all. */
export function HostelPicker({ hostels, value, onChange, all = true, dropdownAbove }: {
  hostels: any[] | undefined; value: number; onChange: (id: number) => void; all?: boolean;
  /** With more hostels than this, the list stays folded until asked for. */
  dropdownAbove?: number;
}) {
  const [open, setOpen] = useState(false);
  if (!hostels || hostels.length < 2) return null;
  const options = [...(all ? [{ value: 0, label: 'All hostels' }] : []), ...hostels.map((h) => ({ value: h.id, label: h.name }))];
  if (dropdownAbove !== undefined && hostels.length > dropdownAbove) {
    const current = options.find((o) => o.value === value)?.label || 'Choose a hostel';
    return (
      <View style={{ gap: 8 }}>
        <Button variant="outline" icon={open ? 'chevron-up' : 'chevron-down'} title={`Hostel: ${current}`}
          onPress={() => setOpen(!open)} />
        {open && <Choice value={value} onChange={(id) => { onChange(id); setOpen(false); }} options={options} />}
      </View>
    );
  }
  return <Choice label="Hostel" value={value} onChange={onChange} options={options} />;
}

/** Screens the person has no permission for say so. The server refuses the calls as well. */
export function Guard({ permission, children }: { permission: string; children: ReactNode }) {
  const { can } = useAuth();
  if (can(permission)) return <>{children}</>;
  return (
    <Screen>
      <Empty icon="lock-closed-outline" title="Not available to you" message="Ask the hostel owner for access." />
    </Screen>
  );
}
