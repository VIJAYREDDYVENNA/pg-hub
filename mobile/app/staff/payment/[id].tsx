import { INVOICE_STATUS } from '@hostelhub/shared/status';
import { useLocalSearchParams } from 'expo-router';
import { useState } from 'react';
import { api } from '../../../src/api';
import { openFile } from '../../../src/files';
import { date, money } from '../../../src/format';
import { useLoad } from '../../../src/hooks';
import { Guard } from '../../../src/staff';
import { Async, Badge, Button, Card, Detail, failed, Screen, Title } from '../../../src/ui';

export default function Payment() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const state = useLoad<any>(() => api.paymentApi.get(Number(id)), [id]);
  const [busy, setBusy] = useState(false);

  const receipt = async (p: any) => {
    setBusy(true);
    try {
      await openFile(`/payments/${p.id}/receipt.pdf`, `${p.receiptNumber}.pdf`, 'application/pdf');
    } catch (e) {
      failed(e);
    } finally {
      setBusy(false);
    }
  };

  return (
    <Guard permission="PAYMENT_VIEW">
      <Screen>
        <Async state={state}>
          {(p) => (
            <>
              <Title>{money(p.amount)}</Title>
              <Badge value={p.status} map={INVOICE_STATUS} />
              <Card>
                <Detail label="Receipt" value={p.receiptNumber} />
                <Detail label="Resident" value={p.residentName} />
                <Detail label="Date" value={date(p.paymentDate)} />
                <Detail label="Method" value={String(p.method).replace('_', ' ')} />
                <Detail label="Reference" value={p.transactionReference} />
                <Detail label="Recorded by" value={p.recordedByName} />
                <Detail label="Notes" value={p.notes} />
              </Card>
              <Button title="Receipt (PDF)" icon="download-outline" loading={busy} onPress={() => receipt(p)} />
            </>
          )}
        </Async>
      </Screen>
    </Guard>
  );
}
