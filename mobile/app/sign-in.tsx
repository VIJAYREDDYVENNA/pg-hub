import { Link } from 'expo-router';
import { useState } from 'react';
import { Image, KeyboardAvoidingView, Platform, ScrollView, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { errorMessage } from '../src/api';
import { useAuth } from '../src/auth';
import { colors } from '../src/theme';
import { Button, Field, Muted, Note, OfflineBanner, s, Title } from '../src/ui';

export default function SignIn() {
  const { signIn, expired } = useAuth();
  const [identifier, setIdentifier] = useState('');
  const [password, setPassword] = useState('');
  const [show, setShow] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  const submit = async () => {
    if (!identifier.trim() || !password) {
      setError('Enter your email address or mobile number, and your password.');
      return;
    }
    setBusy(true);
    setError('');
    try {
      await signIn(identifier.trim(), password);
    } catch (e) {
      setError(errorMessage(e, 'Unable to sign in'));
      setBusy(false);
    }
  };

  return (
    <SafeAreaView style={s.screen}>
      <OfflineBanner />
      <KeyboardAvoidingView style={s.screen} behavior={Platform.OS === 'ios' ? 'padding' : 'height'}>
        <ScrollView contentContainerStyle={[s.content, { paddingTop: 32 }]} keyboardShouldPersistTaps="handled">
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 12 }}>
            <Image source={require('../assets/splash-icon.png')} style={{ width: 56, height: 56 }} />
            <View>
              <Title>HostelHub</Title>
              <Muted>Stay Together, Grow Together</Muted>
            </View>
          </View>
          <Text style={{ fontSize: 24, fontWeight: '700', color: colors.text, marginTop: 16 }}>
            Sign in to your account
          </Text>
          <Muted>Owners, managers and residents all sign in here.</Muted>
          {expired && !error && <Note kind="warning">Your session expired. Please sign in again.</Note>}
          {!!error && <Note kind="danger">{error}</Note>}
          <Field label="Email address or mobile number" value={identifier} onChangeText={setIdentifier}
            autoCapitalize="none" autoCorrect={false} autoComplete="username" keyboardType="email-address"
            placeholder="you@example.com or 9876543210"
            help="Staff use their email address. Residents use their mobile number." />
          <Field label="Password" value={password} onChangeText={setPassword} secureTextEntry={!show}
            autoComplete="current-password" autoCapitalize="none" onSubmitEditing={submit} />
          <Button variant="link" title={show ? 'Hide password' : 'Show password'} onPress={() => setShow(!show)} />
          <Button title="Sign in" icon="log-in-outline" loading={busy} onPress={submit} />
          <Link href={{ pathname: '/code', params: { mobile: identifier.includes('@') ? '' : identifier.trim() } }}
            style={{ textAlign: 'center', color: colors.primaryDeep, fontWeight: '600', padding: 8 }}>
            Resident? Sign in with a one-time code instead
          </Link>
          <Link href="/forgot-password" style={{ textAlign: 'center', color: colors.muted, padding: 8 }}>
            Forgot password?
          </Link>
        </ScrollView>
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
}
