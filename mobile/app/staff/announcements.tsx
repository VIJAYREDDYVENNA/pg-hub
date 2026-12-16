import { useState } from 'react';
import { Switch, View } from 'react-native';
import { api } from '../../src/api';
import { useAuth } from '../../src/auth';
import { useSubmit } from '../../src/form';
import { dateTime } from '../../src/format';
import { usePaged } from '../../src/hooks';
import { HostelPicker, useHostels } from '../../src/staff';
import { Body, Button, Card, confirm, Empty, Field, Heading, Muted, Note, notify, PagedList } from '../../src/ui';

export default function Announcements() {
  const { user, can } = useAuth();
  const isOwner = !!user?.roles?.includes('OWNER');
  const hostels = useHostels();
  const list = usePaged((p) => api.announcementApi.list(p));
  const [hostelId, setHostelId] = useState(0);
  const [title, setTitle] = useState('');
  const [body, setBody] = useState('');
  const [whatsApp, setWhatsApp] = useState(false);
  const { busy, error, setError, run } = useSubmit();
  // Only an owner may address every hostel at once
  const chosen = hostelId || (isOwner ? 0 : hostels.data?.[0]?.id || 0);

  const send = () => {
    if (!title.trim() || !body.trim()) {
      setError('Enter a title and a message');
      return;
    }
    confirm('Send this announcement?', whatsApp ? 'It also goes on WhatsApp to residents who agreed to messages.'
      : 'Residents see it in their app.', 'Send', () => run(async () => {
      const sent: any = await api.announcementApi.create({ hostelId: chosen || null, title: title.trim(),
        body: body.trim(), sendWhatsApp: whatsApp });
      setTitle('');
      setBody('');
      setWhatsApp(false);
      list.reload();
      notify('Announcement sent', sent.whatsappQueued != null
        ? `WhatsApp: ${sent.whatsappQueued} queued, ${sent.whatsappSkipped} without consent.` : undefined);
    }));
  };

  return (
    <PagedList<any> list={list}
      header={can('NOTIFICATION_SEND') ? (
        <View style={{ gap: 12 }}>
          <HostelPicker hostels={hostels.data} value={chosen} onChange={setHostelId} all={isOwner} />
          <Field label="Title" value={title} onChangeText={setTitle} />
          <Field label="Message" value={body} onChangeText={setBody} multiline />
          <View style={{ flexDirection: 'row', gap: 12, alignItems: 'center' }}>
            <Switch value={whatsApp} onValueChange={setWhatsApp} accessibilityLabel="Also send on WhatsApp" />
            <Body>Also send on WhatsApp</Body>
          </View>
          {!!error && <Note kind="danger">{error}</Note>}
          <Button title="Send announcement" loading={busy} onPress={send} />
        </View>
      ) : undefined}
      empty={<Empty icon="megaphone-outline" title="No announcements yet" />}
      render={(a) => (
        <Card>
          <Heading>{a.title}</Heading>
          <Muted>{a.hostelName} · {dateTime(a.createdAt)}</Muted>
          <Body>{a.body}</Body>
        </Card>
      )} />
  );
}
