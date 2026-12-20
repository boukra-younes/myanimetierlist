// Export and import of the tier list as a JSON file: the phone's share sheet to save it, the file picker to read one.
import { Platform } from 'react-native';
import * as Sharing from 'expo-sharing';
import * as DocumentPicker from 'expo-document-picker';
import { File, Paths } from 'expo-file-system';

export async function shareText(name, text, mimeType = 'application/json') {
  if (Platform.OS === 'web') {
    const url = URL.createObjectURL(new Blob([text], { type: mimeType }));
    Object.assign(document.createElement('a'), { href: url, download: name }).click();
    setTimeout(() => URL.revokeObjectURL(url), 5000);
    return;
  }
  const file = new File(Paths.cache, name);
  if (file.exists) file.delete();
  file.create();
  file.write(text);
  await Sharing.shareAsync(file.uri, { mimeType, dialogTitle: 'Save or send the file' });
}

/** The text of a file the person picks, or null when they cancel. */
export async function pickText(maxBytes) {
  const res = await DocumentPicker.getDocumentAsync({ type: ['application/json', 'text/plain', '*/*'], copyToCacheDirectory: true });
  if (res.canceled || !res.assets?.[0]) return null;
  const asset = res.assets[0];
  if (asset.size && asset.size > maxBytes) throw new Error('file is larger than 8 MB');
  if (Platform.OS === 'web') return asset.file ? asset.file.text() : (await fetch(asset.uri)).text();
  return new File(asset.uri).text();
}

/** A MyAnimeList export the person picks (.xml, or .xml.gz as MyAnimeList gives it), as text; null when they cancel. */
export async function pickMalExport() {
  const res = await DocumentPicker.getDocumentAsync({ type: '*/*', copyToCacheDirectory: true });
  if (res.canceled || !res.assets?.[0]) return null;
  const asset = res.assets[0];
  if (asset.size && asset.size > 8 * 1024 * 1024) throw new Error('File is larger than 8 MB');
  const bytes = Platform.OS === 'web'
    ? new Uint8Array(await (asset.file ?? await (await fetch(asset.uri)).blob()).arrayBuffer())
    : await new File(asset.uri).bytes();
  const { gunzipSync, strFromU8 } = require('fflate');
  return strFromU8(bytes[0] === 0x1f && bytes[1] === 0x8b ? gunzipSync(bytes) : bytes);
}
