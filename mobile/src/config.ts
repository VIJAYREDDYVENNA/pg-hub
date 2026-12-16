import Constants from 'expo-constants';

/**
 * Where the backend is. A release build sets EXPO_PUBLIC_API_URL (https). In development, with nothing
 * set, it is assumed to run on the same computer as Metro, which works for a phone on the same Wi-Fi
 * and for the Android emulator alike.
 */
const metroHost = Constants.expoConfig?.hostUri?.split(':')[0];

export const API_URL = (process.env.EXPO_PUBLIC_API_URL
  || `http://${metroHost || '10.0.2.2'}:${process.env.EXPO_PUBLIC_API_PORT || '8080'}`).replace(/\/$/, '');
