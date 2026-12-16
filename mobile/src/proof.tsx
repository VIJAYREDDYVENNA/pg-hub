import { PROOF_METHODS } from '@hostelhub/shared/status';
import { useState } from 'react';
import { Image, Text } from 'react-native';
import { api, errorMessage } from './api';
import { downloadFile, pickUpload, type Upload } from './files';
import { money } from './format';
import { useLoad } from './hooks';
import { Button, Card, Choice, Field, Heading, Muted, Note, notify, s } from './ui';

/**
 * A protected image from the server. It is downloaded first: Android's image view does not reliably send the
 * sign-in header itself.
 */
export function ServerImage({ path, height, label }: { path: string; height: number; label: string }) {
  const image = useLoad(() => downloadFile(path, `image${path.replace(/\//g, '-')}`), [path]);
  if (image.error) return <Note kind="danger">{label} could not be loaded.</Note>;
  if (!image.data) return <Muted>Loading…</Muted>;
  return (
    <Image accessibilityLabel={label} resizeMode="contain" style={{ width: '100%', height }}
      source={{ uri: image.data }} />
  );
}

/** Pay the hostel directly, then send the screenshot. Nothing is marked paid until the hostel accepts it. */
export function ScreenshotPay({ invoice, latest, onSent }: { invoice: any; latest?: any; onSent: () => void }) {
  const info = useLoad<any>(() => api.residentPortalApi.payTo(invoice.id), [invoice.id]);
  const [amount, setAmount] = useState(String(invoice.balance));
  const [method, setMethod] = useState('UPI');
  const [reference, setReference] = useState('');
  const [file, setFile] = useState<Upload | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const value = Number(amount);
  const valid = value > 0 && value <= Number(invoice.balance);

  if (latest?.status === 'PENDING') {
    return <Note kind="warning">Your screenshot for {money(latest.amount)} is waiting for the hostel to check it.</Note>;
  }

  const send = async () => {
    setBusy(true);
    setError(null);
    try {
      await api.residentPortalApi.submitProof(invoice.id, file, { amount: value, method, reference });
      notify('Screenshot sent', 'The hostel will check it and update your bill.');
      setFile(null);
      onSent();
    } catch (e) {
      setError(errorMessage(e));
    } finally {
      setBusy(false);
    }
  };

  const { upi, bank, instructions, note } = info.data || {};
  return (
    <Card>
      <Heading>Pay and upload screenshot</Heading>
      {latest?.status === 'REJECTED' && <Note kind="danger">Not accepted: {latest.reviewNote}</Note>}
      {!!upi && <Text selectable style={s.body}>UPI ID: {upi.upiId} ({upi.payeeName})</Text>}
      {!!upi?.hasQr && <ServerImage path={api.residentPortalApi.qrPath(invoice.id)} height={220} label="UPI QR code" />}
      {!!bank && (
        <Text selectable style={s.body}>
          {bank.accountHolder}, {bank.bankName}{'\n'}A/c {bank.accountNumber}, IFSC {bank.ifsc}
        </Text>
      )}
      {!!info.data && !upi && !bank && <Muted>Ask the hostel for its UPI ID or bank details.</Muted>}
      {!!instructions && <Muted>{instructions}</Muted>}
      {!!note && <Muted>{note}</Muted>}
      <Field label="Amount paid (₹)" value={amount} onChangeText={setAmount} keyboardType="decimal-pad"
        error={valid || !amount ? null : `Enter up to ${money(invoice.balance)}`} />
      <Choice value={method} onChange={setMethod} options={PROOF_METHODS} />
      <Field label="Transaction reference / UTR (optional)" value={reference} onChangeText={setReference}
        maxLength={100} />
      <Button variant="outline" icon="image-outline" title={file ? 'Change screenshot' : 'Choose screenshot'}
        onPress={() => { pickUpload(false).then((picked) => picked && setFile(picked)).catch((e) => setError(errorMessage(e))); }} />
      {!!file && <Image source={{ uri: file.uri }} resizeMode="contain" style={{ width: '100%', height: 220 }} />}
      {!!error && <Note kind="danger">{error}</Note>}
      <Button title="Send for checking" loading={busy} disabled={!file || !valid} onPress={send} />
    </Card>
  );
}
