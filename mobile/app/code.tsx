import { useLocalSearchParams } from 'expo-router';
import { useEffect, useState } from 'react';
import { errorMessage } from '../src/api';
import { useAuth } from '../src/auth';
import { Button, Field, Item, Muted, Note, Screen } from '../src/ui';

/** Mobile number, then the code sent over WhatsApp, then which stay if the number has more than one. */
export default function CodeSignIn() {
  const { requestCode, verifyCode, selectProfile } = useAuth();
  const params = useLocalSearchParams<{ mobile?: string }>();
  const [mobile, setMobile] = useState(params.mobile || '');
  const [code, setCode] = useState('');
  const [challenge, setChallenge] = useState<any>(null);
  const [selection, setSelection] = useState<any>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [resendIn, setResendIn] = useState(0);

  useEffect(() => {
    if (resendIn <= 0) return undefined;
    const timer = setTimeout(() => setResendIn((n) => n - 1), 1000);
    return () => clearTimeout(timer);
  }, [resendIn]);

  const attempt = async (action: () => Promise<void>) => {
    setBusy(true);
    setError('');
    try {
      await action();
    } catch (e) {
      setError(errorMessage(e));
    } finally {
      setBusy(false);
    }
  };

  const send = () => attempt(async () => {
    const res = await requestCode(mobile.trim());
    setChallenge(res);
    setResendIn(res.resendAfterSeconds || 60);
  });

  const verify = () => attempt(async () => setSelection(await verifyCode(challenge.challengeId, code)));

  let step;
  if (selection) {
    step = (
      <>
        <Muted>This number is used at more than one place. Which is you?</Muted>
        {selection.choices.map((c: any) => (
          <Item key={c.residentId} icon="person-outline" title={c.residentName} subtitle={c.hostelName}
            onPress={() => attempt(async () => {
              await selectProfile(challenge.challengeId, selection.selectionToken, c.residentId);
            })} />
        ))}
      </>
    );
  } else if (!challenge) {
    step = (
      <>
        <Muted>Enter the mobile number your hostel has on record. We will send you a code on WhatsApp.</Muted>
        <Field label="Mobile number" value={mobile} onChangeText={setMobile} keyboardType="phone-pad"
          autoComplete="tel" placeholder="9876543210" />
        <Button title="Send code" loading={busy} disabled={!mobile.trim()} onPress={send} />
      </>
    );
  } else {
    step = (
      <>
        <Field label="Six-digit code" value={code} onChangeText={(v) => setCode(v.replace(/\D/g, ''))}
          keyboardType="number-pad" maxLength={6} autoComplete="one-time-code" />
        {/* Only ever present outside production: a test number, or messages are simulated. */}
        {!!challenge.devCode && (
          <Note kind="warning">Test sign-in: nothing was sent to this number. Your code is {challenge.devCode}.</Note>
        )}
        <Button title="Sign in" loading={busy} disabled={code.length < 6} onPress={verify} />
        <Button variant="link" title="Change number" onPress={() => { setChallenge(null); setCode(''); }} />
        <Button variant="link" title={resendIn > 0 ? `Resend in ${resendIn}s` : 'Resend code'}
          disabled={resendIn > 0 || busy} onPress={send} />
      </>
    );
  }

  return (
    <Screen>
      {!!error && <Note kind="danger">{error}</Note>}
      {step}
    </Screen>
  );
}
