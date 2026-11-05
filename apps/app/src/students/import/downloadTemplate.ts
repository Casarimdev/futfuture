import { buildTemplateCsv, TEMPLATE_FILE_NAME } from '@futfuture/shared';
import { File, Paths } from 'expo-file-system';
import { isAvailableAsync, shareAsync } from 'expo-sharing';
import { Platform } from 'react-native';

/**
 * Entrega o modelo de planilha (CSV com exemplos fictícios). Na web, baixa direto; no celular,
 * grava no cache do app e abre o menu de compartilhar (salvar, mandar por WhatsApp ou e-mail).
 * Devolve uma frase de erro, ou `null` se deu certo.
 */
export async function downloadTemplate(): Promise<string | null> {
  const csv = buildTemplateCsv();
  try {
    if (Platform.OS === 'web') {
      const url = URL.createObjectURL(new Blob([csv], { type: 'text/csv;charset=utf-8' }));
      const link = document.createElement('a');
      link.href = url;
      link.download = TEMPLATE_FILE_NAME;
      link.click();
      URL.revokeObjectURL(url);
      return null;
    }
    if (!(await isAvailableAsync())) {
      return 'Este aparelho não deixa compartilhar arquivos. Baixe o modelo pelo computador ou monte a planilha com as colunas abaixo.';
    }
    const file = new File(Paths.cache, TEMPLATE_FILE_NAME);
    if (file.exists) file.delete();
    file.create();
    await file.write(csv);
    await shareAsync(file.uri, {
      mimeType: 'text/csv',
      UTI: 'public.comma-separated-values-text',
      dialogTitle: 'Modelo de planilha de alunos',
    });
    return null;
  } catch {
    return 'Não deu para baixar o modelo. Tente de novo ou monte a planilha com as colunas abaixo.';
  }
}
