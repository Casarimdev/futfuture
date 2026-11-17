import { SCHOOL_BRAND_MESSAGES, checkSchoolLogo, type SchoolLogoType } from '@futfuture/shared';
import { getDocumentAsync, type DocumentPickerAsset } from 'expo-document-picker';
import { File } from 'expo-file-system';
import { Platform } from 'react-native';

export type PickLogoResult =
  | { status: 'canceled' }
  | { status: 'picked'; bytes: Uint8Array; type: SchoolLogoType }
  | { status: 'error'; message: string };

/** A cópia que o seletor deixa no cache do app (só no celular). Nunca lança erro. */
function deleteCachedCopy(asset: DocumentPickerAsset) {
  if (Platform.OS === 'web') return;
  try {
    const file = new File(asset.uri);
    if (file.exists) file.delete();
  } catch {
    // Já apagada ou inacessível: nada a fazer.
  }
}

async function readBytes(asset: DocumentPickerAsset): Promise<Uint8Array> {
  if (Platform.OS === 'web') {
    if (!asset.file) throw new Error('sem arquivo');
    return new Uint8Array(await asset.file.arrayBuffer());
  }
  return new File(asset.uri).bytes();
}

/**
 * Escolhe o escudo (PNG, JPEG ou WebP até 1 MB) com o expo-document-picker, que o app já usa na
 * importação. Tipo e tamanho são conferidos antes de ler; o Storage confere de novo ao gravar.
 */
export async function pickSchoolLogo(): Promise<PickLogoResult> {
  const result = await getDocumentAsync({
    type: ['image/png', 'image/jpeg', 'image/webp'],
    copyToCacheDirectory: true,
    multiple: false,
  });
  if (result.canceled) return { status: 'canceled' };
  const asset = result.assets[0];
  if (!asset) return { status: 'canceled' };
  try {
    const checked = checkSchoolLogo({ mimeType: asset.mimeType, size: asset.size });
    if ('error' in checked) return { status: 'error', message: checked.error };
    const bytes = await readBytes(asset);
    // O tamanho que o seletor informa pode faltar ou errar: confere o que foi lido.
    const again = checkSchoolLogo({ mimeType: checked.type, size: bytes.byteLength });
    if ('error' in again) return { status: 'error', message: again.error };
    return { status: 'picked', bytes, type: checked.type };
  } catch {
    return { status: 'error', message: SCHOOL_BRAND_MESSAGES.unknown };
  } finally {
    deleteCachedCopy(asset);
  }
}
