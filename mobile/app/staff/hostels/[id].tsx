import { ROOM_STATUS } from '@hostelhub/shared/status';
import { router, useLocalSearchParams } from 'expo-router';
import { Text, View } from 'react-native';
import { api } from '../../../src/api';
import { useAuth } from '../../../src/auth';
import { money, placeLine } from '../../../src/format';
import { useLoad } from '../../../src/hooks';
import { Guard } from '../../../src/staff';
import { colors } from '../../../src/theme';
import { Async, Badge, Card, Empty, Heading, Muted, Screen } from '../../../src/ui';

const roomStatus = Object.fromEntries(Object.entries(ROOM_STATUS).map(([k, v]: [string, any]) => [k, {
  label: v.label,
  cls: k === 'VACANT' ? 'success' : k === 'PARTIALLY_OCCUPIED' ? 'info' : k === 'UNDER_MAINTENANCE' ? 'warning' : 'secondary',
}]));

export default function Rooms() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const { can } = useAuth();
  const state = useLoad<any>(() => api.roomApi.list({ hostelId: Number(id), size: 200 }), [id]);
  const canAllocate = (bed: any) => bed.state === 'AVAILABLE' && can('RESIDENT_MANAGE');
  return (
    <Guard permission="HOSTEL_VIEW">
      <Screen refreshing={state.refreshing} onRefresh={state.reload}>
        <Async state={state}>
          {(page) => (page.content.length ? (
            <>
              {page.content.map((room: any) => (
                <Card key={room.id}>
                  <Heading>Room {room.roomNumber}</Heading>
                  <Muted>{placeLine(room.buildingName, room.floorName, `${money(room.monthlyRentPerBed)} a bed`)}</Muted>
                  <Badge value={room.status} map={roomStatus} />
                  {room.beds?.map((bed: any) => (
                    <View key={bed.id} style={{ flexDirection: 'row', justifyContent: 'space-between', gap: 8, paddingVertical: 4 }}>
                      <Text style={{ color: colors.text }}>Bed {bed.label}</Text>
                      <Text style={{ flex: 1, textAlign: 'right', color: bed.resident || canAllocate(bed) ? colors.primaryDeep : colors.muted }}
                        onPress={bed.resident ? () => router.push(`/staff/residents/${bed.resident.residentId}`)
                          : canAllocate(bed) ? () => router.push(`/staff/admit?bedId=${bed.id}&hostelId=${id}`) : undefined}>
                        {bed.resident?.name || (bed.reservation ? `Reserved: ${bed.reservation.guestName}`
                          : bed.state === 'UNDER_MAINTENANCE' ? 'Maintenance'
                            : canAllocate(bed) ? 'Vacant · Allocate' : 'Vacant')}
                      </Text>
                    </View>
                  ))}
                </Card>
              ))}
              {page.totalElements > page.content.length && <Muted>Showing the first {page.content.length} rooms.</Muted>}
            </>
          ) : <Empty title="No rooms yet" message="Add rooms in the web app." />)}
        </Async>
      </Screen>
    </Guard>
  );
}
