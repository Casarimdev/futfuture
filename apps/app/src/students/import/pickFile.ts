import { IMPORT_MAX_FILE_BYTES, ImportFileError, importFileErrorMessage } from '@futfuture/shared';
import { getDocumentAsync, type DocumentPickerAsset } from 'expo-document-picker';
import { File } from 'expo-file-system';
import { Platform } from 'react-native';

export type PickResult =
  | { status: 'canceled' }
  | { status: 'picked'; name: string; bytes: Uint8Array }
  | { status: 'error'; message: string };

const ACCEPTED_EXTENSION = /\.(xlsx|csv|txt)$/i;

// Na web o seletor filtra pela extensão. No celular, pelo tipo: o Android costuma rotular o
// .csv como "application/vnd.ms-excel" (o mesmo do .xls), por isso a extensão é conferida de
// novo depois da escolha.
const PICKER_TYPES =
  Platform.OS === 'web'
    ? ['.xlsx', '.csv', '.txt']
    : [
        'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
        'text/csv',
        'text/comma-separated-values',
        'text/plain',
        'application/vnd.ms-excel',
      ];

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
    if (!asset.file) throw new ImportFileError('file_corrupt');
    return new Uint8Array(await asset.file.arrayBuffer());
  }
  return new File(asset.uri).bytes();
}

/**
 * Escolhe a planilha e lê os bytes no aparelho. O arquivo não sobe para lugar nenhum; a cópia
 * do cache é apagada logo depois de lida, também quando a leitura dá erro.
 */
export async function pickImportFile(): Promise<PickResult> {
  const result = await getDocumentAsync({
    type: PICKER_TYPES,
    copyToCacheDirectory: true,
    multiple: false,
  });
  if (result.canceled) return { status: 'canceled' };
  const asset = result.assets[0];
  if (!asset) return { status: 'canceled' };

  try {
    if (!ACCEPTED_EXTENSION.test(asset.name)) {
      throw new ImportFileError('not_a_spreadsheet');
    }
    if (asset.size !== undefined && asset.size > IMPORT_MAX_FILE_BYTES) {
      throw new ImportFileError('file_too_large');
    }
    return { status: 'picked', name: asset.name, bytes: await readBytes(asset) };
  } catch (error) {
    return { status: 'error', message: importFileErrorMessage(error) };
  } finally {
    deleteCachedCopy(asset);
  }
}
