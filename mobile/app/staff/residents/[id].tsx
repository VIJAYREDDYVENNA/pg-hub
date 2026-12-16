import { inviteResult } from '@hostelhub/shared/invite';
import { MESSAGE_STATUS } from '@hostelhub/shared/status';
import { router, useLocalSearchParams } from 'expo-router';
import { api } from '../../../src/api';
import { useAuth } from '../../../src/auth';
import { date, dateTime, money } from '../../../src/format';
import { useLoad } from '../../../src/hooks';
import { Guard } from '../../../src/staff';
import { openFile } from '../../../src/files';
import { Async, Badge, Button, Card, confirm, Detail, failed, Heading, Item, Muted, notify, Screen, Title } from '../../../src/ui';

export default function ResidentProfile() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const { can } = useAuth();
  const state = useLoad<any>(() => api.residentApi.get(Number(id)), [id]);
  // These are extras: the profile still shows if one of them is refused or fails.
  const portal = useLoad<any>(() => api.residentApi.portalAccess(Number(id)).catch(() => null), [id]);
  const documents = useLoad<any>(() => api.documentRequestApi.list({ residentId: Number(id) }).catch(() => []), [id]);
  const messages = useLoad<any>(() => api.whatsappApi.messages({ residentId: Number(id), size: 5 }).catch(() => null), [id]);

  const sendAppAccess = () => api.residentApi.sendAppAccess(Number(id)).then((result: any) => {
    const outcome = inviteResult(result);
    notify(outcome.ok ? 'Sent' : 'Not sent', outcome.message);
    portal.reload();
  }).catch(failed);

  const setAccess = (enabled: boolean) => confirm(enabled ? 'Turn on app access?' : 'Turn off app access?',
    enabled ? 'The resident can sign in with their mobile number.' : 'The resident is signed out everywhere.',
    enabled ? 'Turn on' : 'Turn off',
    () => api.residentApi.setPortalAccess(Number(id), enabled).then(portal.reload).catch(failed), !enabled);

  return (
    <Guard permission="RESIDENT_VIEW">
      <Screen refreshing={state.refreshing} onRefresh={state.reload}>
        <Async state={state}>
          {(r) => {
            const stay = r.currentAdmission;
            return (
              <>
                <Title>{r.fullName}</Title>
                <Muted>{r.mobile} · {r.hostelName}</Muted>
                <Badge value={r.status} />
                {can('RESIDENT_MANAGE') && (
                  <Button variant="outline" title="Edit details" icon="create-outline"
                    onPress={() => router.push(`/staff/resident-form?id=${r.id}`)} />
                )}
                {!stay && r.status !== 'INACTIVE' && can('RESIDENT_MANAGE') && (
                  <Button title="Admit to a bed" icon="bed-outline" onPress={() => router.push(`/staff/admit?residentId=${r.id}`)} />
                )}
                {can('PAYMENT_COLLECT') && (
                  <Button title="Collect payment" icon="cash-outline" onPress={() => router.push(`/staff/collect?residentId=${r.id}`)} />
                )}

                {r.status === 'CHECKED_OUT' && can('RESIDENT_MANAGE') && (
                  <Button variant="outline" title="Delete resident" icon="trash-outline"
                    onPress={() => confirm('Delete this resident?', 'They leave the resident list and lose app access. Their bills and receipts are kept.',
                      'Delete', () => api.residentApi.remove(Number(id)).then(() => router.back()).catch(failed), true)} />
                )}

                <Card>
                  <Heading>Stay</Heading>
                  {stay ? (
                    <>
                      <Detail label="Room" value={stay.currentBed ? `${stay.currentBed.roomNumber} · Bed ${stay.currentBed.bedLabel}` : 'Not assigned'} />
                      <Detail label="Monthly rent" value={money(stay.monthlyRent)} />
                      <Detail label="Deposit" value={money(stay.securityDeposit)} />
                      <Detail label="Since" value={date(stay.admissionDate)} />
                      {!!stay.expectedCheckoutDate && <Detail label="Leaving" value={date(stay.expectedCheckoutDate)} />}
                    </>
                  ) : <Muted>No current stay.</Muted>}
                </Card>

                <Card>
                  <Heading>Balance</Heading>
                  <Detail label="Outstanding" value={money(r.balance?.outstanding)} />
                  <Detail label="Overdue" value={money(r.balance?.overdue)} />
                  <Detail label="Credit" value={money(r.balance?.credit)} />
                  <Detail label="Deposit held" value={money(r.balance?.depositHeld)} />
                </Card>

                <Card>
                  <Heading>Details</Heading>
                  <Detail label="Email" value={r.email} />
                  <Detail label="Alternate mobile" value={r.alternateMobile} />
                  <Detail label="Emergency contact" value={[r.emergencyContactName, r.emergencyContactPhone].filter(Boolean).join(' ')} />
                  <Detail label="Guardian" value={[r.guardianName, r.guardianPhone].filter(Boolean).join(' ')} />
                  <Detail label="Address" value={r.address} />
                  <Detail label="WhatsApp messages" value={r.whatsappOptIn ? 'Agreed' : 'Not agreed'} />
                </Card>

                {portal.data && (
                  <Card>
                    <Heading>Resident app access</Heading>
                    <Detail label="Access" value={portal.data.enabled ? 'On' : 'Off'} />
                    {!!portal.data.lastLoginAt && <Detail label="Last sign-in" value={dateTime(portal.data.lastLoginAt)} />}
                    {can('RESIDENT_PORTAL_MANAGE') && (
                      <>
                        <Button variant="outline" title={portal.data.enabled ? 'Turn off' : 'Turn on'}
                          onPress={() => setAccess(!portal.data.enabled)} />
                        <Button title="App access" icon="phone-portrait-outline" onPress={sendAppAccess} />
                      </>
                    )}
                  </Card>
                )}

                {!!documents.data?.length && (
                  <>
                    <Heading>Requested documents</Heading>
                    {documents.data.map((d: any) => (
                      <Item key={d.id} icon="document-outline" title={d.label} subtitle={<Badge value={d.status} />} />
                    ))}
                  </>
                )}
                {!!r.documents?.length && (
                  <>
                    <Heading>Files</Heading>
                    {r.documents.map((f: any) => (
                      <Item key={f.id} icon="attach-outline" title={f.originalName}
                        onPress={() => openFile(String(f.url).replace(/^\/api/, ''), f.originalName, f.contentType).catch(failed)} />
                    ))}
                  </>
                )}
                {!!messages.data?.content?.length && (
                  <>
                    <Heading>Recent WhatsApp messages</Heading>
                    {messages.data.content.map((m: any) => (
                      <Card key={m.id}>
                        <Badge value={m.status} map={MESSAGE_STATUS} />
                        <Muted>{dateTime(m.createdAt)}{m.simulated ? ' · simulated' : ''}</Muted>
                        <Muted>{m.body}</Muted>
                      </Card>
                    ))}
                  </>
                )}
              </>
            );
          }}
        </Async>
      </Screen>
    </Guard>
  );
}
