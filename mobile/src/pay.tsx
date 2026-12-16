import { attemptResult, fromPaise, partialAmountError, toPaise } from '@hostelhub/shared/payments';
import { useRef, useState } from 'react';
import { Linking, Modal, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { WebView } from 'react-native-webview';
import { errorMessage } from './api';
import { API_URL } from './config';
import { money } from './format';
import { colors } from './theme';
import { Button, Card, Choice, Field, Heading, Muted, Note, notify, s } from './ui';

export type PayApi = {
  createOrder: (amount: number) => Promise<any>;
  confirm: (providerOrderId: string, fields: Record<string, string>) => Promise<any>;
  refresh: (attemptId: number) => Promise<any>;
};

const RETURN_URL = `${API_URL}/api/public/app-return/razorpay`;

/** Razorpay Checkout as a page of its own. `redirect` is required: the JS handler does not fire in a WebView. */
export function checkoutHtml(checkout: any) {
  const options = {
    key: checkout.key,
    order_id: checkout.orderId,
    amount: checkout.amount,
    currency: checkout.currency,
    name: 'HostelHub',
    description: checkout.description,
    theme: { color: colors.primary },
    redirect: true,
    callback_url: RETURN_URL,
    webview_intent: true,
  };
  const json = JSON.stringify(options).replace(/</g, '\\u003c');
  return `<!DOCTYPE html><html><head><meta name="viewport" content="width=device-width, initial-scale=1"></head>
<body><script>
var send=function(m){window.ReactNativeWebView.postMessage(JSON.stringify(m));};
var s=document.createElement('script');s.src='https://checkout.razorpay.com/v1/checkout.js';
s.onerror=function(){send({type:'load-error'});};
s.onload=function(){var o=${json};o.modal={ondismiss:function(){send({type:'dismiss'});}};new Razorpay(o).open();};
document.body.appendChild(s);
</script></body></html>`;
}

const titles: Record<string, string> = {
  success: 'Payment received', failed: 'Payment failed', pending: 'Waiting for the bank',
  cancelled: 'Payment window closed', error: 'Could not continue',
};
const kinds: any = { success: 'success', failed: 'danger', pending: 'warning', cancelled: 'secondary', error: 'danger' };

/**
 * Full or part payment of one invoice. As on the web, success is shown only after the server has checked
 * the payment with the provider.
 */
export function PayPanel({ api, balance, gateway, onChanged }: {
  api: PayApi; balance: number; gateway: any; onChanged: () => void;
}) {
  const balancePaise = toPaise(balance);
  const partialAllowed = gateway?.partialPayments !== false && balancePaise > toPaise(gateway?.minPartialAmount ?? 100);
  const [mode, setMode] = useState<'FULL' | 'PARTIAL'>('FULL');
  const [amount, setAmount] = useState('');
  const [busy, setBusy] = useState(false);
  const [result, setResult] = useState<any>(null);
  const [checkout, setCheckout] = useState<any>(null);
  const order = useRef<any>(null);
  const answered = useRef(false);

  const chosen = mode === 'FULL' ? balancePaise : toPaise(amount);
  const amountError = mode === 'PARTIAL'
    ? partialAmountError(amount, balance, gateway?.minPartialAmount, money) : null;

  const finish = (attempt: any) => {
    // The bill leaves the screen's pay section once nothing is owed, so say so in a dialog too.
    if (attempt?.status === 'SUCCEEDED') {
      notify('Payment received', `${money(attempt.amount)} paid${attempt.receiptNumber ? ` · Receipt ${attempt.receiptNumber}` : ''}`);
    }
    setResult(attemptResult(attempt));
    onChanged();
  };

  const run = async (task: () => Promise<void>, attemptId?: number) => {
    setBusy(true);
    try {
      await task();
    } catch (e) {
      setResult({ kind: 'error', message: errorMessage(e), attempt: attemptId ? { id: attemptId } : undefined });
    } finally {
      setBusy(false);
    }
  };

  const verify = (fields: Record<string, string>) => run(async () => {
    let attempt = await api.confirm(order.current.checkout.orderId, fields);
    // Razorpay can report a payment as authorised a moment before capturing it.
    for (let i = 0; i < 5 && attempt?.status === 'PENDING' && order.current.checkout.provider === 'razorpay'; i += 1) {
      await new Promise((resolve) => { setTimeout(resolve, 2000); });
      attempt = await api.refresh(attempt.id).catch(() => attempt);
    }
    finish(attempt);
  }, order.current.attemptId);

  const start = () => {
    setResult(null);
    answered.current = false;
    run(async () => {
      order.current = await api.createOrder(Number(fromPaise(chosen)));
      setCheckout(order.current);
    });
  };

  const close = () => {
    setCheckout(null);
    if (!answered.current) setResult({ kind: 'cancelled', attempt: { id: order.current.attemptId } });
    onChanged();
  };

  const onMessage = (raw: string) => {
    let message: any;
    try { message = JSON.parse(raw); } catch { return; }
    if (message.type === 'dismiss') close();
    if (message.type === 'load-error') {
      answered.current = true;
      setCheckout(null);
      setResult({ kind: 'error', message: 'Could not load the payment window. Check your connection.' });
    }
    if (message.type === 'return') {
      answered.current = true;
      setCheckout(null);
      if (message.fields.razorpay_signature) verify(message.fields);
      // A failure carries no signature; ask the server what the provider says.
      else run(async () => finish(await api.refresh(order.current.attemptId)), order.current.attemptId);
    }
  };

  const simulate = (outcome: string) => {
    answered.current = true;
    setCheckout(null);
    verify({ mock_payment_id: `pay_mock_${Math.random().toString(36).slice(2, 10)}`, mock_outcome: outcome });
  };

  if (result?.kind === 'success') {
    const a = result.attempt;
    return (
      <Note kind="success">
        Payment received. {money(a.amount)} paid{a.receiptNumber ? ` · Receipt ${a.receiptNumber}` : ''}
        {a.simulated ? ' · SIMULATED' : ''}
      </Note>
    );
  }

  const razorpay = checkout?.checkout?.provider === 'razorpay';
  return (
    <Card>
      <Heading>Pay online</Heading>
      {gateway?.mode === 'TEST' && <Note kind="warning">{gateway.provider} Test Mode. No real money is charged.</Note>}
      {gateway?.mode === 'SIMULATED' && <Note kind="warning">Simulated payments. Nothing is charged.</Note>}
      {result && (
        <Note kind={kinds[result.kind]}>
          {titles[result.kind]}{result.message ? `. ${result.message}` : ''}
          {result.kind === 'cancelled' ? '. If money was deducted, use “Check status”. Otherwise you can try again.' : ''}
        </Note>
      )}
      {(result?.kind === 'pending' || result?.kind === 'cancelled') && result.attempt?.id && (
        <Button variant="outline" title="Check status" icon="refresh" disabled={busy}
          onPress={() => run(async () => finish(await api.refresh(result.attempt.id)), result.attempt.id)} />
      )}
      <Muted>Outstanding balance: {money(balance)}</Muted>
      {partialAllowed && (
        <Choice value={mode} onChange={setMode}
          options={[{ value: 'FULL', label: 'Pay full amount' }, { value: 'PARTIAL', label: 'Pay part' }]} />
      )}
      {mode === 'PARTIAL' && (
        <Field label="Amount (₹)" value={amount} onChangeText={setAmount} keyboardType="decimal-pad"
          error={amount ? amountError : null}
          help={`Minimum ${money(gateway?.minPartialAmount ?? 100)}. The rest stays due.`} />
      )}
      <Button icon="card-outline" loading={busy} disabled={!!amountError || !(chosen > 0)} onPress={start}
        title={`Pay ${chosen > 0 ? money(chosen / 100) : ''}`} />

      <Modal visible={!!checkout} animationType="slide" onRequestClose={close}>
        <SafeAreaView style={s.screen}>
          <View style={{ padding: 8 }}><Button variant="link" title="Close without paying" onPress={close} /></View>
          {razorpay && (
            <WebView originWhitelist={['*']} javaScriptEnabled domStorageEnabled setSupportMultipleWindows={false}
              source={{ html: checkoutHtml(checkout.checkout), baseUrl: API_URL }}
              onMessage={(e) => onMessage(e.nativeEvent.data)}
              onShouldStartLoadWithRequest={(request) => {
                // upi://, gpay://, intent:// and the like belong to other apps.
                if (/^(https?|about|data):/i.test(request.url)) return true;
                Linking.openURL(request.url).catch(() => setResult({ kind: 'error',
                  message: 'No app on this phone can open that payment option.' }));
                return false;
              }} />
          )}
          {!!checkout && !razorpay && (
            <View style={s.content}>
              <Note kind="warning">SIMULATED. No real payment is made. Choose what the bank should report:</Note>
              <Button title="Payment succeeds" onPress={() => simulate('SUCCESS')} />
              <Button variant="outline" title="Payment fails" onPress={() => simulate('FAILED')} />
              <Button variant="outline" title="Bank is slow (stays pending)" onPress={() => simulate('PENDING')} />
            </View>
          )}
        </SafeAreaView>
      </Modal>
    </Card>
  );
}
