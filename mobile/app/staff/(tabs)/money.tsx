import { INVOICE_STATUS } from '@hostelhub/shared/status';
import { router } from 'expo-router';
import { useState } from 'react';
import { View } from 'react-native';
import { api } from '../../../src/api';
import { date, money } from '../../../src/format';
import { useLoad, usePaged } from '../../../src/hooks';
import { Badge, Button, Card, Choice, Detail, Empty, Item, PagedList } from '../../../src/ui';

export default function Money() {
  const [view, setView] = useState<'invoices' | 'payments'>('invoices');
  const summary = useLoad<any>(() => api.paymentApi.summary());
  const list = usePaged((p) => (view === 'invoices' ? api.invoiceApi.list(p) : api.paymentApi.list(p)), [view]);

  return (
    <PagedList<any> list={list}
      header={(
        <View style={{ gap: 12 }}>
          {summary.data && (
            <Card>
              <Detail label="Collected today" value={money(summary.data.todayCollections)} />
              <Detail label="Collected this month" value={money(summary.data.monthCollections)} />
              <Detail label="Outstanding" value={money(summary.data.totalOutstanding)} />
            </Card>
          )}
          <Button variant="outline" icon="image-outline" title="Screenshots to verify"
            onPress={() => router.push('/staff/verify')} />
          <Button variant="outline" icon="add-circle-outline" title="Extra charges"
            onPress={() => router.push('/staff/extra-charges')} />
          <Choice value={view} onChange={setView}
            options={[{ value: 'invoices', label: 'Bills' }, { value: 'payments', label: 'Payments' }]} />
        </View>
      )}
      empty={<Empty icon="receipt-outline" title={view === 'invoices' ? 'No bills yet' : 'No payments yet'} />}
      render={(x) => (x.invoiceNumber ? (
        <Item title={`${x.residentName} · ${money(x.balance > 0 ? x.balance : x.totalAmount)}`}
          subtitle={`${x.invoiceNumber} · due ${date(x.dueDate)}`} right={<Badge value={x.status} map={INVOICE_STATUS} />}
          onPress={() => router.push(`/staff/invoice/${x.id}`)} />
      ) : (
        <Item title={`${x.residentName} · ${money(x.amount)}`} subtitle={`${x.receiptNumber} · ${date(x.paymentDate)}`}
          right={<Badge value={x.status} map={INVOICE_STATUS} />} onPress={() => router.push(`/staff/payment/${x.id}`)} />
      ))} />
  );
}
