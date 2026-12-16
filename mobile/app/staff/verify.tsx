import { PROOF_METHODS, PROOF_STATUS } from '@hostelhub/shared/status';
import { useState } from 'react';
import { api, errorMessage } from '../../src/api';
import { useAuth } from '../../src/auth';
import { date, money } from '../../src/format';
import { useLoad } from '../../src/hooks';
import { ServerImage } from '../../src/proof';
import { Async, Badge, Button, Card, confirm, Detail, Empty, Field, Note, Screen } from '../../src/ui';

/** Screenshots from residents: accept (records the payment) or reject with a reason. */
export default function Verify() {
  const { can } = useAuth();
  const state = useLoad<any[]>(() => api.paymentApi.proofs());
  const [openId, setOpenId] = useState<number | null>(null);
  const [note, setNote] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const decide = async (task: () => Promise<unknown>) => {
    setBusy(true);
    setError(null);
    try {
      await task();
      setOpenId(null);
      state.reload();
    } catch (e) {
      setError(errorMessage(e));
    } finally {
      setBusy(false);
    }
  };

  return (
    <Screen refreshing={state.refreshing} onRefresh={state.reload}>
      <Async state={state}>
        {(proofs: any[]) => (!proofs.length ? <Empty icon="image-outline" title="No screenshots to check" /> : (
          <>
            {proofs.map((p) => (
              <Card key={p.id}>
                <Detail label={p.residentName} value={money(p.amount)} />
                <Detail label="Bill" value={p.invoiceNumber} />
                <Detail label="Paid by" value={PROOF_METHODS.find((m) => m.value === p.method)?.label || p.method} />
                {!!p.reference && <Detail label="Reference" value={p.reference} />}
                <Detail label="Sent" value={date(p.createdAt)} />
                <Badge value={p.status} map={PROOF_STATUS} />
                {!!p.reviewNote && <Note kind="danger">{p.reviewNote}</Note>}
                <Button variant="link" title={openId === p.id ? 'Hide screenshot' : 'View screenshot'}
                  onPress={() => { setOpenId(openId === p.id ? null : p.id); setNote(''); setError(null); }} />
                {openId === p.id && (
                  <>
                    <ServerImage path={api.paymentApi.proofFilePath(p.id)} height={380} label="Payment screenshot" />
                    {!!error && <Note kind="danger">{error}</Note>}
                    {p.status === 'PENDING' && can('PAYMENT_COLLECT') && (
                      <>
                        <Note kind="warning">Check your bank or UPI app for this money before accepting.</Note>
                        <Button title="Accept and record payment" loading={busy}
                          onPress={() => confirm('Accept payment?', `${money(p.amount)} from ${p.residentName}`, 'Accept',
                            () => decide(() => api.paymentApi.approveProof(p.id)))} />
                        <Field label="Reason for not accepting" value={note} onChangeText={setNote} maxLength={500} />
                        <Button variant="danger" title="Reject" disabled={busy || !note.trim()}
                          onPress={() => decide(() => api.paymentApi.rejectProof(p.id, note))} />
                      </>
                    )}
                  </>
                )}
              </Card>
            ))}
          </>
        ))}
      </Async>
    </Screen>
  );
}
