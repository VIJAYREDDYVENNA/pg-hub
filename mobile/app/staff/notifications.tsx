import { router } from 'expo-router';
import { api } from '../../src/api';
import { dateTime } from '../../src/format';
import { usePaged } from '../../src/hooks';
import { Body, Button, Card, Empty, failed, Heading, Muted, PagedList } from '../../src/ui';

/** Web links such as /residents/5 or /maintenance?id=3, turned into app screens. */
const screenFor = (link?: string) => {
  const [, kind, id] = /^\/([a-z]+)(?:\/|\?id=)?(\d+)?/.exec(link || '') || [];
  if (kind === 'residents' && id) return `/staff/residents/${id}` as const;
  if (kind === 'payments' && id) return `/staff/payment/${id}` as const;
  if (kind === 'maintenance' && id) return `/staff/maintenance/${id}` as const;
  if (kind === 'enquiries' && id) return `/staff/enquiries/form?id=${id}` as const;
  if (kind === 'announcements') return '/staff/announcements' as const;
  return null;
};

export default function Notifications() {
  const list = usePaged((p) => api.notificationApi.list(p));

  const open = async (n: any) => {
    if (!n.read) await api.notificationApi.read(n.id).catch(() => undefined);
    const target = screenFor(n.link);
    if (target) router.push(target);
    else list.reload();
  };

  return (
    <PagedList<any> list={list}
      header={<Button variant="link" title="Mark all as read"
        onPress={() => api.notificationApi.readAll().then(list.reload).catch(failed)} />}
      empty={<Empty icon="notifications-outline" title="No notifications" />}
      render={(n) => (
        <Card onPress={() => open(n)}>
          <Heading>{n.read ? n.title : `● ${n.title}`}</Heading>
          <Muted>{dateTime(n.createdAt)}</Muted>
          <Body>{n.message}</Body>
        </Card>
      )} />
  );
}
