import { MAINTENANCE_STATUS, PRIORITY } from '@hostelhub/shared/status';
import { useLocalSearchParams } from 'expo-router';
import { useState } from 'react';
import { api } from '../../../src/api';
import { openFile, pickUpload } from '../../../src/files';
import { useSubmit } from '../../../src/form';
import { dateTime } from '../../../src/format';
import { useLoad } from '../../../src/hooks';
import { Guard } from '../../../src/staff';
import { Async, Badge, Body, Button, Card, Choice, failed, Field, Heading, Item, Muted, Note, Screen, Title } from '../../../src/ui';

const STATUSES = Object.entries(MAINTENANCE_STATUS).map(([value, meta]: [string, any]) => ({ value, label: meta.label }));

export default function Request() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const state = useLoad<any>(() => api.maintenanceApi.get(Number(id)), [id]);
  const [status, setStatus] = useState('');
  const [note, setNote] = useState('');
  const { busy, error, run } = useSubmit();

  const change = () => run(async () => {
    await api.maintenanceApi.changeStatus(Number(id), { status, note: note.trim() || null });
    setStatus('');
    setNote('');
    await state.reload();
  });

  const addPhoto = async () => {
    try {
      const file = await pickUpload(false);
      if (!file) return;
      await api.maintenanceApi.uploadImage(Number(id), file as any);
      await state.reload();
    } catch (e) {
      failed(e);
    }
  };

  return (
    <Guard permission="MAINTENANCE_MANAGE">
      <Screen refreshing={state.refreshing} onRefresh={state.reload}>
        <Async state={state}>
          {(m) => (
            <>
              <Title>{m.title}</Title>
              <Badge value={m.status} map={MAINTENANCE_STATUS} />
              <Badge value={m.priority} map={PRIORITY} />
              <Muted>{[m.hostelName, m.roomNumber && `Room ${m.roomNumber}`, m.reportedByName && `by ${m.reportedByName}`].filter(Boolean).join(' · ')}</Muted>
              {!!m.description && <Body>{m.description}</Body>}
              {m.images?.map((f: any) => (
                <Item key={f.id} icon="image-outline" title={f.originalName}
                  onPress={() => openFile(String(f.url).replace(/^\/api/, ''), f.originalName, f.contentType).catch(failed)} />
              ))}
              <Button variant="outline" title="Add a photo" icon="camera-outline" onPress={addPhoto} />
              <Card>
                <Heading>Change status</Heading>
                <Choice options={STATUSES.filter((s) => s.value !== m.status)} value={status} onChange={setStatus} />
                <Field label="Note (optional)" value={note} onChangeText={setNote} />
                {!!error && <Note kind="danger">{error}</Note>}
                <Button title="Update" disabled={!status} loading={busy} onPress={change} />
              </Card>
              <Heading>History</Heading>
              {m.history?.map((h: any) => (
                <Card key={h.id}>
                  <Badge value={h.statusTo} map={MAINTENANCE_STATUS} />
                  <Muted>{dateTime(h.createdAt)}</Muted>
                  {!!h.note && <Body>{h.note}</Body>}
                </Card>
              ))}
            </>
          )}
        </Async>
      </Screen>
    </Guard>
  );
}
