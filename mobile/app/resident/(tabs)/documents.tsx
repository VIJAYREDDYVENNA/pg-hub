import { useState } from 'react';
import { View } from 'react-native';
import { api } from '../../../src/api';
import { useAuth } from '../../../src/auth';
import { openFile, pickUpload } from '../../../src/files';
import { dateTime } from '../../../src/format';
import { usePaged } from '../../../src/hooks';
import { Badge, Button, Card, Empty, failed, Heading, Muted, notify, PagedList } from '../../../src/ui';

export default function Documents() {
  const { user } = useAuth();
  const list = usePaged((p) => api.residentPortalApi.documentsPage(p));
  const [sending, setSending] = useState<number | null>(null);

  const send = async (doc: any) => {
    try {
      const file = await pickUpload(true);
      if (!file) return;
      setSending(doc.id);
      await api.residentPortalApi.uploadDocument(doc.id, file);
      notify('Sent', 'The hostel can see it now.');
      list.reload();
    } catch (e) {
      failed(e);
    } finally {
      setSending(null);
    }
  };

  return (
    <PagedList<any> list={list}
      empty={<Empty icon="folder-outline" title="Nothing to send" message="The hostel has not asked you for any documents." />}
      header={user?.readOnly ? <Muted>Your stay has ended, so you can no longer send documents.</Muted> : undefined}
      render={(d) => (
        <Card>
          <Heading>{d.label}</Heading>
          <Badge value={d.status} />
          {!!d.note && <Muted>{d.note}</Muted>}
          {!!d.fileName && (
            <Muted>{d.fileName}{d.submittedAt ? ` · sent ${dateTime(d.submittedAt)}` : ''}</Muted>
          )}
          <View style={{ gap: 8 }}>
            {d.status === 'SUBMITTED' && (
              <Button variant="outline" title="Open" icon="open-outline"
                onPress={() => openFile(api.residentPortalApi.documentFileUrl(d.id), d.fileName || 'document',
                  d.contentType).catch(failed)} />
            )}
            {!user?.readOnly && (d.status === 'REQUESTED' || d.status === 'SUBMITTED') && (
              <Button variant={d.status === 'REQUESTED' ? 'primary' : 'link'} loading={sending === d.id}
                title={d.status === 'REQUESTED' ? 'Send document' : 'Replace'}
                onPress={() => send(d)} />
            )}
          </View>
        </Card>
      )} />
  );
}
