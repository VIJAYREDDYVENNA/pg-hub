import { router } from 'expo-router';
import { useState } from 'react';
import { Image } from 'react-native';
import { api, authHeader } from '../../src/api';
import { useAuth } from '../../src/auth';
import { API_URL } from '../../src/config';
import { pickUpload } from '../../src/files';
import { date, money } from '../../src/format';
import { useLoad } from '../../src/hooks';
import { Async, Badge, Button, Card, confirm, Detail, failed, Heading, Muted, Note, notify, Screen } from '../../src/ui';

export default function Stay() {
  const { user } = useAuth();
  const [uploading, setUploading] = useState(false);
  const [photoVersion, setPhotoVersion] = useState(0);
  const state = useLoad(async () => {
    const [stay, profile, notices] = await Promise.all([
      api.residentPortalApi.me(), api.residentPortalApi.profile(), api.residentPortalApi.vacateRequests(),
    ]);
    return { stay, profile, notices };
  });

  const changePhoto = async () => {
    try {
      const file = await pickUpload(false);
      if (!file) return;
      setUploading(true);
      await api.residentPortalApi.uploadPhoto(file);
      setPhotoVersion((v) => v + 1);
      notify('Your photo is updated.');
      await state.reload();
    } catch (e) {
      failed(e);
    } finally {
      setUploading(false);
    }
  };

  const withdraw = (id: number) => confirm('Withdraw your notice?',
    'The hostel will be told that you are staying after all.', 'Withdraw', async () => {
      try {
        await api.residentPortalApi.withdrawNotice(id);
        notify('Your notice has been withdrawn.');
        state.reload();
      } catch (e) {
        failed(e);
      }
    });

  return (
    <Screen refreshing={state.refreshing} onRefresh={state.reload}>
      <Async state={state}>
        {({ stay, profile, notices }) => {
          const pending = notices.find((n: any) => n.status === 'PENDING');
          const approved = notices.find((n: any) => n.status === 'APPROVED');
          return (
            <>
              <Card>
                <Heading>Your details</Heading>
                <Badge value={stay.status} />
                {!!profile.photoUrl && (
                  <Image accessibilityLabel="Your photo" style={{ width: 88, height: 88, borderRadius: 44 }}
                    source={{ uri: `${API_URL}${api.residentPortalApi.photoUrl()}?v=${photoVersion}`, headers: authHeader() }} />
                )}
                {!user?.readOnly && (
                  <Button variant="link" loading={uploading} title={profile.photoUrl ? 'Change photo' : 'Add a photo'}
                    onPress={changePhoto} />
                )}
                <Detail label="Name" value={profile.fullName} />
                <Detail label="Mobile" value={profile.mobile} />
                <Detail label="ID document" value={profile.idDocumentType
                  ? [profile.idDocumentType, profile.idDocumentNumber].filter(Boolean).join(' · ') : undefined} />
                <Muted>Your name, mobile number and ID details are kept by the hostel. Ask them to correct these.</Muted>
                <Detail label="Email" value={profile.email} />
                <Detail label="Other mobile" value={profile.alternateMobile} />
                <Detail label="Date of birth" value={profile.dateOfBirth ? date(profile.dateOfBirth) : undefined} />
                <Detail label="Gender" value={profile.gender} />
                <Detail label="Occupation" value={profile.occupation} />
                <Detail label="Address" value={profile.address} />
                <Detail label="Emergency contact"
                  value={[profile.emergencyContactName, profile.emergencyContactPhone].filter(Boolean).join(' · ')} />
                <Detail label="Guardian" value={[profile.guardianName,
                  profile.guardianRelation && `(${profile.guardianRelation})`, profile.guardianPhone].filter(Boolean).join(' ')} />
                {!user?.readOnly && (
                  <Button variant="outline" title="Edit" icon="create-outline"
                    onPress={() => router.push('/resident/edit-profile')} />
                )}
              </Card>
              <Card>
                <Heading>Your room</Heading>
                <Detail label="Hostel" value={stay.hostelName} />
                <Detail label="Room" value={stay.roomNumber
                  ? `${stay.roomNumber}${stay.bedLabel ? ` · Bed ${stay.bedLabel}` : ''}` : undefined} />
                <Detail label="Staying since" value={date(stay.admissionDate)} />
                <Detail label="Monthly rent" value={money(stay.monthlyRent)} />
              </Card>
              <Card>
                <Heading>Leaving</Heading>
                {approved && (
                  <Note kind="success">Your notice is approved. Your last day is {date(approved.approvedCheckoutDate)}.</Note>
                )}
                {pending && (
                  <>
                    <Note>You have asked to leave on {date(pending.requestedCheckoutDate)}. Waiting for the hostel to confirm.</Note>
                    <Button variant="outline" title="Withdraw" onPress={() => withdraw(pending.id)} />
                  </>
                )}
                {!pending && !approved && !user?.readOnly && (
                  <>
                    <Muted>Planning to move out? Let the hostel know so they can plan, and so your dues can be settled.</Muted>
                    <Button variant="outline" title="Give notice" onPress={() => router.push('/resident/leave')} />
                  </>
                )}
                {notices.filter((n: any) => !['PENDING', 'APPROVED'].includes(n.status)).map((n: any) => (
                  <Detail key={n.id} label={`Asked to leave on ${date(n.requestedCheckoutDate)}`}
                    value={<Badge value={n.status} />} />
                ))}
              </Card>
            </>
          );
        }}
      </Async>
    </Screen>
  );
}
