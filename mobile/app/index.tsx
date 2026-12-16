import { Redirect } from 'expo-router';
import { useAuth } from '../src/auth';

export default function Index() {
  const { status, isResident, isSuperAdmin } = useAuth();
  if (status !== 'signedIn') return <Redirect href="/sign-in" />;
  if (isResident) return <Redirect href="/resident" />;
  return <Redirect href={isSuperAdmin ? '/web-only' : '/staff'} />;
}
