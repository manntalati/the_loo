import { ImageManipulator, SaveFormat } from 'expo-image-manipulator';
import * as ImagePicker from 'expo-image-picker';
import { Platform } from 'react-native';

export const UNREADABLE_PHOTO = "That photo couldn't be opened. Try a different one.";

/**
 * Lets someone pick a photo, and shrinks it so its longest side is at most `size`. A
 * phone's own photos are several megabytes, which adds up to store and to download.
 * Resolves to null if they back out. Throws if the photo can't be read.
 */
export async function choosePhoto(size: number, square = false): Promise<string | null> {
  const picked = await ImagePicker.launchImageLibraryAsync({ mediaTypes: ['images'], allowsEditing: square, aspect: square ? [1, 1] : undefined });
  if (picked.canceled) return null;
  const { uri, width, height } = picked.assets[0];
  const work = ImageManipulator.manipulate(uri);
  if (Math.max(width, height) > size) work.resize(width >= height ? { width: size } : { height: size });
  // On the web a saved file's link dies with the page, so keep the picture itself.
  const web = Platform.OS === 'web';
  const saved = await (await work.renderAsync()).saveAsync({ format: SaveFormat.JPEG, compress: 0.75, base64: web });
  return web ? `data:image/jpeg;base64,${saved.base64}` : saved.uri;
}
