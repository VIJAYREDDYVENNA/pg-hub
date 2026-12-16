import Constants from 'expo-constants';
import * as Device from 'expo-device';
import { router } from 'expo-router';
import { useEffect } from 'react';
import { Platform } from 'react-native';
import { api } from './api';
import { useAuth } from './auth';

/** Where a notification's link leads in the app. */
const SCREENS = {
  '/bills': '/resident/bills',
  '/stay': '/resident/stay',
  '/leave': '/resident/leave',
  '/notices': '/resident/notices',
} as const;

export type NotificationScreen = typeof SCREENS[keyof typeof SCREENS] | '/resident/notifications';

export const screenFor = (link?: string | null): NotificationScreen =>
  SCREENS[link as keyof typeof SCREENS] || '/resident/notifications';

/** Expo Go cannot receive remote pushes, and a token needs the EAS project id from the build. */
export const pushProjectId = (): string | null => {
  if (Constants.executionEnvironment === 'storeClient' || !Device.isDevice) return null;
  return Constants.expoConfig?.extra?.eas?.projectId || Constants.easConfig?.projectId || null;
};

async function register(projectId: string): Promise<string | null> {
  // Loaded only here: importing it inside Expo Go raises errors.
  const Notifications = require('expo-notifications');
  Notifications.setNotificationHandler({
    handleNotification: async () => ({
      shouldShowBanner: true, shouldShowList: true, shouldPlaySound: true, shouldSetBadge: false,
    }),
  });
  if (Platform.OS === 'android') {
    await Notifications.setNotificationChannelAsync('default', {
      name: 'HostelHub', importance: Notifications.AndroidImportance.DEFAULT,
    });
  }
  let { status } = await Notifications.getPermissionsAsync();
  if (status !== 'granted') ({ status } = await Notifications.requestPermissionsAsync());
  if (status !== 'granted') return null;
  return (await Notifications.getExpoPushTokenAsync({ projectId })).data;
}

/** Registers this phone for the signed-in resident and forgets it again at sign-out. */
export function usePushRegistration() {
  const { status, isResident, beforeSignOut } = useAuth();
  const active = status === 'signedIn' && isResident;

  useEffect(() => {
    const projectId = pushProjectId();
    if (!active || !projectId) return undefined;
    let cancelled = false;
    let subscription: { remove: () => void } | undefined;
    (async () => {
      try {
        const token = await register(projectId);
        if (!token || cancelled) return;
        await api.residentPortalApi.registerDevice(token, Platform.OS === 'ios' ? 'IOS' : 'ANDROID');
        beforeSignOut.current = () => api.residentPortalApi.removeDevice(token);
        const Notifications = require('expo-notifications');
        subscription = Notifications.addNotificationResponseReceivedListener((response: any) =>
          router.push(screenFor(response.notification.request.content.data?.link)));
      } catch {
        // Push is extra: the inbox still shows everything.
      }
    })();
    return () => {
      cancelled = true;
      subscription?.remove();
    };
  }, [active, beforeSignOut]);
}
