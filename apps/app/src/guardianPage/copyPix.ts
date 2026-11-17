import { Platform } from 'react-native';

/**
 * Copia o Pix copia e cola (a página do responsável é web). Sem permissão de área de
 * transferência (ex.: endereço sem https no celular), devolve `false` e a tela mostra o código
 * para copiar à mão. Sem biblioteca nova.
 */
export async function copyPix(text: string): Promise<boolean> {
  if (Platform.OS !== 'web' || typeof navigator === 'undefined' || !navigator.clipboard) {
    return false;
  }
  try {
    await navigator.clipboard.writeText(text);
    return true;
  } catch {
    return false;
  }
}
