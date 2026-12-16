import { api } from './api';
import { useLoad } from './hooks';
import { Choice, Empty, Screen } from './ui';
import { ReactNode } from 'react';
import { useAuth } from './auth';

export const useHostels = () => useLoad<any[]>(() => api.hostelApi.list());

/** "All hostels" plus one chip per hostel. Hidden when there is only one. 0 means all. */
export function HostelPicker({ hostels, value, onChange, all = true }: {
  hostels: any[] | undefined; value: number; onChange: (id: number) => void; all?: boolean;
}) {
  if (!hostels || hostels.length < 2) return null;
  return (
    <Choice label="Hostel" value={value} onChange={onChange}
      options={[...(all ? [{ value: 0, label: 'All hostels' }] : []), ...hostels.map((h) => ({ value: h.id, label: h.name }))]} />
  );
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
