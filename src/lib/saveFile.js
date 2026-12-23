// Saves a picture or backup to the device, and says where it went. A browser downloads it. The phone apps ignore
// downloads, so there it is written natively: on Android into the gallery or the Download folder, on an iPhone
// through the share sheet ("Save Image", "Save to Files").
import { isNativeApp } from './native.js';

export const ALBUM = 'Tier List';
export const TOO_OLD = 'This version of the app cannot save files yet. Update the app, or open the website in your browser and save it there.';

const base64 = (blob) => new Promise((resolve, reject) => {
  const reader = new FileReader();
  reader.onload = () => resolve(reader.result.slice(reader.result.indexOf(',') + 1));
  reader.onerror = () => reject(new Error('Could not read the file.'));
  reader.readAsDataURL(blob);
});

/** "poster.jpg" -> "poster-2.jpg": when a file of that name belongs to an earlier installation of the app. */
export const another = (name, tag) => name.replace(/(\.\w+)?$/, `-${tag}$1`);

async function inApp(blob, name, win) {
  const [{ Capacitor }, { Filesystem, Directory }, { Share }] = await Promise.all([import('@capacitor/core'), import('@capacitor/filesystem'), import('@capacitor/share')]);
  if (!Capacitor.isPluginAvailable('Filesystem')) throw new Error(TOO_OLD);
  const data = await base64(blob);
  if (win.androidBridge) {
    const folder = `${blob.type.startsWith('image/') ? 'Pictures' : 'Download'}/${ALBUM}`;
    const write = (as) => Filesystem.writeFile({ path: `${folder}/${as}`, directory: Directory.ExternalStorage, data, recursive: true });
    try {
      await write(name).catch(() => write(another(name, Date.now())));
      return folder.startsWith('Pictures') ? `Saved to your gallery, in the album “${ALBUM}”.` : `Saved in your Download folder, under “${ALBUM}”.`;
    } catch { /* not allowed on this phone: let the person choose a place */ }
  }
  const { uri } = await Filesystem.writeFile({ path: name, directory: Directory.Cache, data });
  try { await Share.share({ files: [uri] }); } catch (e) { if (/cancel/i.test(e?.message ?? '')) return ''; throw e; }
  return 'Saved to the place you chose.';
}

/** Resolves to a sentence saying where the file is, or '' when the person called it off. */
export async function saveFile(blob, name, win = window) {
  if (isNativeApp(win)) return inApp(blob, name, win);
  const url = URL.createObjectURL(blob);
  Object.assign(document.createElement('a'), { href: url, download: name }).click();
  setTimeout(() => URL.revokeObjectURL(url), 5000);
  return 'Saved to your downloads.';
}

/** Saves text (a backup, a table) and tells the person where it went. */
export const saveText = (name, text, notify) => saveFile(new Blob([text], { type: name.endsWith('.csv') ? 'text/csv' : 'application/json' }), name)
  .then((where) => { if (where) notify(where); }, (e) => notify(e.message, true));
