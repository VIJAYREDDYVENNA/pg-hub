import { ENQUIRY_STATUS } from '@hostelhub/shared/status';
import { router } from 'expo-router';
import { api } from '../../../src/api';
import { date } from '../../../src/format';
import { usePaged } from '../../../src/hooks';
import { Guard } from '../../../src/staff';
import { Badge, Button, Empty, Item, PagedList } from '../../../src/ui';

export default function Enquiries() {
  const list = usePaged((p) => api.enquiryApi.list(p));
  return (
    <Guard permission="ENQUIRY_MANAGE">
      <PagedList<any> list={list}
        header={<Button title="Add enquiry" icon="add" onPress={() => router.push('/staff/enquiries/form')} />}
        empty={<Empty icon="chatbubbles-outline" title="No enquiries" />}
        render={(e) => (
          <Item title={e.fullName} right={<Badge value={e.status} map={ENQUIRY_STATUS} />}
            subtitle={[e.mobile, e.nextFollowUpDate && `follow up ${date(e.nextFollowUpDate)}`].filter(Boolean).join(' · ')}
            onPress={() => router.push(`/staff/enquiries/form?id=${e.id}`)} />
        )} />
    </Guard>
  );
}
