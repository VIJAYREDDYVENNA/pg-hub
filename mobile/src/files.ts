import * as DocumentPicker from 'expo-document-picker';
import { File, Paths } from 'expo-file-system';
import * as ImagePicker from 'expo-image-picker';
import * as Sharing from 'expo-sharing';
import { ActionSheetIOS, Alert, Platform } from 'react-native';
import { authHeader, refreshSession } from './api';
import { API_URL } from './config';

/** Downloads a protected file and hands it to the system viewer (view, save or share). */
export async function openFile(path: string, filename: string, mimeType?: string) {
  const uri = await downloadFile(path, filename);
  await Sharing.shareAsync(uri, { mimeType, dialogTitle: filename });
}

/** Downloads a protected file into the app's cache and returns where it is. */
export async function downloadFile(path: string, filename: string) {
  const target = new File(Paths.cache, filename.replace(/[^\w.-]+/g, '_'));
  const download = () => File.downloadFileAsync(`${API_URL}/api${path}`, target,
    { headers: authHeader(), idempotent: true });
  try {
    await download();
  } catch {
    // Most likely the access token ran out: get a new one and try once more.
    await refreshSession();
    await download();
  }
  return target.uri;
}

export type Upload = { uri: string; name: string; type: string };

const fromImage = (result: ImagePicker.ImagePickerResult): Upload | null => {
  const asset = result.canceled ? null : result.assets[0];
  if (!asset) return null;
  const type = asset.mimeType || 'image/jpeg';
  return { uri: asset.uri, type, name: asset.fileName || `photo.${type.split('/')[1] || 'jpg'}` };
};

/** Compressed to keep well under the server's 5 MB limit. */
const IMAGE_OPTIONS: ImagePicker.ImagePickerOptions = { mediaTypes: ['images'], quality: 0.6 };

async function takePhoto() {
  const permission = await ImagePicker.requestCameraPermissionsAsync();
  if (!permission.granted) {
    Alert.alert('Camera not allowed', 'Allow camera access in your phone settings to take a photo.');
    return null;
  }
  return fromImage(await ImagePicker.launchCameraAsync(IMAGE_OPTIONS));
}

const fromLibrary = async () => fromImage(await ImagePicker.launchImageLibraryAsync(IMAGE_OPTIONS));

async function fromFiles(): Promise<Upload | null> {
  const result = await DocumentPicker.getDocumentAsync({ type: ['application/pdf', 'image/*'] });
  const asset = result.canceled ? null : result.assets[0];
  return asset ? { uri: asset.uri, name: asset.name, type: asset.mimeType || 'application/pdf' } : null;
}

/** Asks where the file comes from. Resolves to null if the person backs out. */
export function pickUpload(allowFiles: boolean): Promise<Upload | null> {
  const sources = [
    { text: 'Take a photo', run: takePhoto },
    { text: 'Choose a photo', run: fromLibrary },
    ...(allowFiles ? [{ text: 'Choose a file', run: fromFiles }] : []),
  ];
  return new Promise((resolve, reject) => {
    const choose = (index: number) => {
      const source = sources[index];
      if (source) source.run().then(resolve, reject);
      else resolve(null);
    };
    if (Platform.OS === 'ios') {
      ActionSheetIOS.showActionSheetWithOptions(
        { options: [...sources.map((s) => s.text), 'Cancel'], cancelButtonIndex: sources.length }, choose);
      return;
    }
    // Android alerts hold three buttons; pressing outside cancels.
    Alert.alert('Add from', undefined, sources.map((s, i) => ({ text: s.text, onPress: () => choose(i) })),
      { cancelable: true, onDismiss: () => resolve(null) });
  });
}
