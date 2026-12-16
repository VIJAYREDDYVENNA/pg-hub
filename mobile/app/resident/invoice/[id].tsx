import { ATTEMPT_STATUS, INVOICE_STATUS } from '@hostelhub/shared/status';
import { useLocalSearchParams } from 'expo-router';
import { api } from '../../../src/api';
import { date, dateTime, label, money } from '../../../src/format';
import { useLoad } from '../../../src/hooks';
import { Async, Badge, Card, Detail, Empty, Heading, Item, Screen } from '../../../src/ui';

export default function Invoice() {
  const id = Number(useLocalSearchParams<{ id: string }>().id);
  const state = useLoad(async () => {
    const [invoices, attempts] = await Promise.all([
      api.residentPortalApi.invoices(), api.residentPortalApi.attempts(id),
    ]);
    return { invoice: invoices.find((i: any) => i.id === id) || null, attempts };
  }, [id]);

  return (
    <Screen refreshing={state.refreshing} onRefresh={state.reload}>
      <Async state={state}>
        {({ invoice, attempts }) => (!invoice ? <Empty title="This bill could not be found" /> : (
          <>
            <Card>
              <Heading>{invoice.invoiceNumber}</Heading>
              <Badge value={invoice.status} map={INVOICE_STATUS} />
              <Detail label="For" value={label(invoice.invoiceType)} />
              {!!invoice.periodStart && (
                <Detail label="Period" value={`${date(invoice.periodStart)} to ${date(invoice.periodEnd)}`} />
              )}
              <Detail label="Due date" value={date(invoice.dueDate)} />
              <Detail label="Total" value={money(invoice.totalAmount)} />
              <Detail label="Paid" value={money(invoice.amountPaid)} />
              <Detail label="Balance" value={money(invoice.balance)} />
            </Card>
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
