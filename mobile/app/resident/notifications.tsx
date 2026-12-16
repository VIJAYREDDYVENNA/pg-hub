import { router } from 'expo-router';
import { api } from '../../src/api';
import { dateTime } from '../../src/format';
import { usePaged } from '../../src/hooks';
import { screenFor } from '../../src/push';
import { Body, Button, Card, Empty, failed, Heading, Muted, PagedList } from '../../src/ui';

export default function Notifications() {
  const list = usePaged((p) => api.residentPortalApi.notificationsPage(p));

  const open = async (n: any) => {
    try {
      if (!n.read) await api.residentPortalApi.markNotificationRead(n.id);
    } catch {
      // Opening still works; it stays marked unread.
    }
    const target = screenFor(n.link);
    if (target === '/resident/notifications') list.reload();
    else router.push(target);
  };

  return (
    <PagedList<any> list={list}
      header={list.items.some((n) => !n.read) ? (
        <Button variant="link" title="Mark all as read"
          onPress={() => api.residentPortalApi.markAllNotificationsRead().then(list.reload).catch(failed)} />
      ) : undefined}
      empty={<Empty icon="notifications-outline" title="No notifications" message="Updates about your stay appear here." />}
      render={(n) => (
        <Card onPress={() => open(n)}>
          <Heading>{n.read ? n.title : `● ${n.title}`}</Heading>
          <Muted>{dateTime(n.createdAt)}</Muted>
          <Body>{n.body}</Body>
        </Card>
      )} />
  );
}
