import { Platform, Share } from 'react-native';

/** Na web dá para copiar; no celular, o compartilhar do sistema faz esse papel (manda direto ao grupo ou copia). */
export const CAN_COPY = Platform.OS === 'web';

export const COPY_LABEL = CAN_COPY ? 'Copiar texto' : 'Compartilhar texto';

export const COPIED_MESSAGE = 'Texto copiado. Cole no grupo da turma no WhatsApp.';

export const COPY_FAILED_MESSAGE =
  'Não deu para copiar. Selecione o texto do comunicado e copie à mão.';

/**
 * Copia o texto (web) ou abre o compartilhar do sistema (celular), como no convite da equipe.
 * Sem biblioteca nova. Devolve se deu certo.
 */
export async function copyOrShareText(text: string): Promise<boolean> {
  try {
    if (CAN_COPY) {
      if (typeof navigator === 'undefined' || !navigator.clipboard) return false;
      await navigator.clipboard.writeText(text);
      return true;
    }
    await Share.share({ message: text });
    return true;
  } catch {
    return false;
  }
}
