import { INVOICE_STATUS } from '@hostelhub/shared/status';
import { router, useLocalSearchParams } from 'expo-router';
import { api } from '../../../src/api';
import { useAuth } from '../../../src/auth';
import { date, money } from '../../../src/format';
import { useLoad } from '../../../src/hooks';
import { PayPanel } from '../../../src/pay';
import { Guard } from '../../../src/staff';
import { Async, Badge, Button, Card, confirm, Detail, failed, Heading, Item, Muted, notify, Screen, Title } from '../../../src/ui';

export default function Invoice() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const { can } = useAuth();
  const state = useLoad<any>(() => api.invoiceApi.get(Number(id)), [id]);
  const gateway = useLoad<any>(() => api.onlinePaymentApi.config().catch(() => null));

  const remind = (inv: any) => confirm('Send a reminder?', `To ${inv.residentName} for ${money(inv.balance)}.`, 'Send',
    () => api.whatsappApi.invoiceReminder(inv.id).then((m: any) => notify(
      m.status === 'SKIPPED_NO_CONSENT' ? 'No WhatsApp consent' : 'Reminder recorded',
      m.status === 'SKIPPED_NO_CONSENT' ? 'No WhatsApp message was sent. The app inbox still shows the reminder.'
        : m.simulated ? 'This was a simulated message.' : 'Sent on WhatsApp.')).catch(failed));

  return (
    <Guard permission="PAYMENT_VIEW">
      <Screen refreshing={state.refreshing} onRefresh={state.reload}>
        <Async state={state}>
          {(inv) => {
            const open = Number(inv.balance) > 0 && !['CANCELLED', 'WAIVED'].includes(inv.status);
            return (
              <>
                <Title>{inv.invoiceNumber}</Title>
                <Badge value={inv.status} map={INVOICE_STATUS} />
                <Card onPress={() => router.push(`/staff/residents/${inv.residentId}`)}>
                  <Heading>{inv.residentName}</Heading>
                  <Muted>{[inv.hostelName, inv.roomNumber && `Room ${inv.roomNumber}`].filter(Boolean).join(' · ')}</Muted>
                </Card>
                <Card>
                  <Detail label="Due date" value={date(inv.dueDate)} />
                  {inv.items?.map((i: any) => <Detail key={i.id} label={i.description} value={money(i.amount)} />)}
                  <Detail label="Total" value={money(inv.totalAmount)} />
                  <Detail label="Paid" value={money(inv.amountPaid)} />
                  <Detail label="Balance" value={money(inv.balance)} />
                </Card>
                {open && can('PAYMENT_COLLECT') && (
                  <Button title="Record a payment" icon="cash-outline"
                    onPress={() => router.push(`/staff/collect?residentId=${inv.residentId}&amount=${inv.balance}&invoiceId=${inv.id}`)} />
                )}
                {open && can('NOTIFICATION_SEND') && (
                  <Button variant="outline" title="Send reminder" icon="notifications-outline" onPress={() => remind(inv)} />
                )}
                {open && can('PAYMENT_COLLECT') && gateway.data?.enabled !== false && gateway.data && (
                  <PayPanel api={api.onlinePaymentApi.forInvoice(inv.id)} balance={Number(inv.balance)}
                    gateway={gateway.data} onChanged={state.reload} />
                )}
                {!!inv.payments?.length && <Heading>Payments</Heading>}
                {inv.payments?.map((p: any) => (
                  <Item key={p.paymentId} title={money(p.amount)} subtitle={`${p.receiptNumber} · ${date(p.paymentDate)}`}
                    onPress={() => router.push(`/staff/payment/${p.paymentId}`)} />
                ))}
              </>
            );
          }}
        </Async>
      </Screen>
    </Guard>
  );
}
