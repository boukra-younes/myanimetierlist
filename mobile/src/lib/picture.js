// "Save as picture": the view is captured as a PNG and handed to the phone's share sheet (save to Photos, send, post).
// On the web build, it downloads instead.
import { Platform } from 'react-native';
import { captureRef } from 'react-native-view-shot';
import * as Sharing from 'expo-sharing';

export async function savePicture(ref, name, width = 1080) {
  if (!ref.current) throw new Error('Nothing to save yet');
  if (Platform.OS === 'web') {
    const uri = await captureRef(ref, { format: 'png', quality: 1, result: 'data-uri' });
    Object.assign(document.createElement('a'), { href: uri, download: `${name}.png` }).click();
    return 'saved';
  }
  const uri = await captureRef(ref, { format: 'png', quality: 1, width });
  if (!(await Sharing.isAvailableAsync())) throw new Error('This phone cannot share pictures');
  await Sharing.shareAsync(uri, { mimeType: 'image/png', dialogTitle: 'Save or share your picture' });
  return 'shared';
}
