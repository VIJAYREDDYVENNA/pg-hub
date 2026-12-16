import { api } from '../../src/api';
import { dateTime } from '../../src/format';
import { usePaged } from '../../src/hooks';
import { Body, Card, Empty, Heading, Muted, PagedList } from '../../src/ui';

export default function Notices() {
  const list = usePaged((p) => api.residentPortalApi.announcementsPage(p));
  return (
    <PagedList<any> list={list}
      empty={<Empty icon="megaphone-outline" title="No notices" message="Nothing from your hostel yet." />}
      render={(a) => (
        <Card>
          <Heading>{a.title}</Heading>
          <Muted>{dateTime(a.createdAt)}</Muted>
          <Body>{a.body}</Body>
        </Card>
      )} />
  );
}
