import { INVOICE_STATUS } from '@hostelhub/shared/status';
import { router } from 'expo-router';
import { useState } from 'react';
import { Text, View } from 'react-native';
import { api } from '../../../src/api';
import { date, label, money } from '../../../src/format';
import { openFile } from '../../../src/files';
import { useLoad, usePaged } from '../../../src/hooks';
import { colors } from '../../../src/theme';
import { Badge, Button, Card, Choice, Detail, Empty, failed, Item, PagedList } from '../../../src/ui';

const views = [{ value: 'bills', label: 'Bills' }, { value: 'payments', label: 'Payments you have made' }] as const;

export default function Bills() {
  const [view, setView] = useState<'bills' | 'payments'>('bills');
  const summary = useLoad<any>(() => api.residentPortalApi.dashboard(), [], 20000);
  const invoices = usePaged((p) => api.residentPortalApi.invoicesPage(p));
  const payments = usePaged((p) => api.residentPortalApi.paymentsPage(p));
  const due = Number(summary.data?.outstandingBalance || 0);

  const header = (
    <View style={{ gap: 12 }}>
      <Card>
        <Detail label={due > 0 ? 'Outstanding' : 'Nothing due'} value={money(due)} />
        <Detail label="Unpaid bills" value={String(summary.data?.openInvoiceCount ?? 0)} />
      </Card>
      <Choice options={views} value={view} onChange={setView} />
    </View>
  );

  if (view === 'bills') {
    return (
      <PagedList<any> list={invoices} header={header}
        empty={<Empty icon="receipt-outline" title="No bills yet" message="Your rent bills will appear here." />}
        render={(i) => (
          <Item icon="receipt-outline" title={i.invoiceNumber}
            onPress={() => router.push({ pathname: '/resident/invoice/[id]', params: { id: String(i.id) } })}
            subtitle={(
              <View style={{ gap: 4 }}>
                <Text style={{ color: colors.muted, fontSize: 13 }}>Due {date(i.dueDate)}</Text>
                <Badge value={i.status} map={INVOICE_STATUS} />
              </View>
            )}
            right={<Text style={{ fontWeight: '700', color: colors.text }}>{money(i.balance)}</Text>} />
        )} />
    );
  }

  return (
    <PagedList<any> list={payments} header={header}
      empty={<Empty icon="wallet-outline" title="No payments yet" />}
      render={(p) => (
        <Item icon="checkmark-circle-outline" title={money(p.amount)} subtitle={`${date(p.paymentDate)} · ${label(p.method)}`}
          right={(
            <Button variant="outline" title="Receipt" icon="download-outline"
              onPress={() => openFile(api.residentPortalApi.receiptUrl(p.id), `receipt-${p.receiptNumber}.pdf`,
                'application/pdf').catch(failed)} />
          )} />
      )} />
  );
}
