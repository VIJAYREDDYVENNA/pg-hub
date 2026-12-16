import { ATTEMPT_STATUS, INVOICE_STATUS } from '@hostelhub/shared/status';
import { useLocalSearchParams } from 'expo-router';
import { useState } from 'react';
import { api } from '../../../src/api';
import { useAuth } from '../../../src/auth';
import { PayPanel } from '../../../src/pay';
import { date, dateTime, label, money } from '../../../src/format';
import { useLoad } from '../../../src/hooks';
import { ScreenshotPay } from '../../../src/proof';
import { Async, Badge, Card, Choice, Detail, Empty, Heading, Item, Screen } from '../../../src/ui';

export default function Invoice() {
  const id = Number(useLocalSearchParams<{ id: string }>().id);
  const { user } = useAuth();
  const [way, setWay] = useState<'online' | 'screenshot'>('online');
  const state = useLoad(async () => {
    const [invoices, attempts, gateway, proofs] = await Promise.all([
      api.residentPortalApi.invoices(), api.residentPortalApi.attempts(id),
      api.residentPortalApi.paymentConfig().catch(() => null),
      api.residentPortalApi.proofs().catch(() => []),
    ]);
    return { invoice: invoices.find((i: any) => i.id === id) || null, attempts, gateway, proofs };
  }, [id]);

  return (
    <Screen refreshing={state.refreshing} onRefresh={state.reload}>
      <Async state={state}>
        {({ invoice, attempts, gateway, proofs }) => (!invoice ? <Empty title="This bill could not be found" /> : (
          <>
            <Card>
              <Heading>{invoice.invoiceNumber}</Heading>
              <Badge value={invoice.status} map={INVOICE_STATUS} />
              <Detail label="For" value={label(invoice.invoiceType)} />
              {!!invoice.periodStart && (
                <Detail label="Period" value={`${date(invoice.periodStart)} to ${date(invoice.periodEnd)}`} />
              )}
              {(invoice.items || []).map((l: any, n: number) => (
                <Detail key={n} label={l.description} value={money(l.amount)} />
              ))}
              <Detail label="Due date" value={date(invoice.dueDate)} />
              <Detail label="Total" value={money(invoice.totalAmount)} />
              <Detail label="Paid" value={money(invoice.amountPaid)} />
              <Detail label="Balance" value={money(invoice.balance)} />
            </Card>
            {Number(invoice.balance) > 0 && !user?.readOnly && (
              <>
                <Choice value={way} onChange={setWay}
                  options={[{ value: 'online', label: 'Pay online' }, { value: 'screenshot', label: 'Upload screenshot' }]} />
                {way === 'online' ? (
                  <PayPanel api={api.residentPortalApi.forInvoice(invoice.id)} balance={Number(invoice.balance)}
                    gateway={gateway} onChanged={state.reload} />
                ) : (
                  <ScreenshotPay invoice={invoice} onSent={state.reload}
                    latest={proofs.find((p: any) => p.invoiceId === invoice.id)} />
                )}
              </>
            )}
            {attempts.length > 0 && <Heading>Online payment attempts</Heading>}
            {attempts.map((a: any) => (
              <Item key={a.id} title={money(a.amount)} subtitle={dateTime(a.createdAt)}
                right={<Badge value={a.status} map={ATTEMPT_STATUS} />} />
            ))}
          </>
        ))}
      </Async>
    </Screen>
  );
}
