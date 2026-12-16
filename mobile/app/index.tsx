import { router } from 'expo-router';
import { useEffect } from 'react';
import { useAuth } from '../src/auth';
import { Loading, s } from '../src/ui';
import { View } from 'react-native';

/**
 * Where "/" leads depends on who is signed in. The replace is deferred by one tick: right after signing
 * in, the protected screens are only just being registered, and an immediate redirect is dropped.
 */
export default function Index() {
  const { status, isResident, isSuperAdmin } = useAuth();
  const target = status !== 'signedIn' ? '/sign-in'
    : isResident ? '/resident' : isSuperAdmin ? '/web-only' : '/staff';

  useEffect(() => {
    const timer = setTimeout(() => router.replace(target), 0);
    return () => clearTimeout(timer);
  }, [target]);

  return <View style={[s.screen, { justifyContent: 'center' }]}><Loading /></View>;
}
