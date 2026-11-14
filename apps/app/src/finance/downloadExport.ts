import { XLSX_MIME_TYPE } from '@futfuture/shared';
import { File, Paths } from 'expo-file-system';
import { isAvailableAsync, shareAsync } from 'expo-sharing';
import { Platform } from 'react-native';

/**
 * Entrega o .xlsx da exportação. Na web, baixa direto; no celular, grava no cache do app e abre
 * o menu de compartilhar (salvar em Arquivos, mandar por e-mail). Mesmo caminho do modelo de
 * planilha (students/import/downloadTemplate.ts). Devolve uma frase de erro, ou `null`.
 */
export async function downloadExport(bytes: Uint8Array, fileName: string): Promise<string | null> {
  try {
    if (Platform.OS === 'web') {
      const url = URL.createObjectURL(new Blob([bytes as BlobPart], { type: XLSX_MIME_TYPE }));
      const link = document.createElement('a');
      link.href = url;
      link.download = fileName;
      link.click();
      // Revogar só depois: alguns navegadores ainda leem o endereço logo após o clique.
      setTimeout(() => URL.revokeObjectURL(url), 1000);
      return null;
    }
    if (!(await isAvailableAsync())) {
      return 'Este aparelho não deixa compartilhar arquivos. Exporte pelo computador.';
    }
    const file = new File(Paths.cache, fileName);
    if (file.exists) file.delete();
    file.create();
    await file.write(bytes);
    await shareAsync(file.uri, {
      mimeType: XLSX_MIME_TYPE,
      UTI: 'org.openxmlformats.spreadsheetml.sheet',
      dialogTitle: 'Dados da escola',
    });
    return null;
  } catch {
    return 'Não deu para gerar o arquivo. Tente de novo.';
  }
}
