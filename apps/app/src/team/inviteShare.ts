import { invitePath } from '@futfuture/shared';
import * as Linking from 'expo-linking';
import { Platform, Share } from 'react-native';

/**
 * Link completo do convite. Na web, o endereço do site aberto; no app, por enquanto, o endereço
 * de desenvolvimento do Expo (o domínio definitivo é da tarefa 25).
 */
export function inviteLink(token: string): string {
  return Linking.createURL(invitePath(token));
}

/** Na web dá para copiar; no celular, o compartilhar do sistema faz esse papel. */
export const CAN_COPY = Platform.OS === 'web';

/**
 * Copia o link (web) ou abre o compartilhar do sistema com a mensagem (celular). Devolve se deu
 * certo. Sem biblioteca nova: área de transferência do navegador e `Share` do React Native.
 */
export async function copyOrShareInvite(link: string, message: string): Promise<boolean> {
  try {
    if (CAN_COPY) {
      if (typeof navigator === 'undefined' || !navigator.clipboard) return false;
      await navigator.clipboard.writeText(link);
      return true;
    }
    await Share.share({ message });
    return true;
  } catch {
    // Permissão negada ou compartilhar fechado: a tela diz para copiar à mão.
    return false;
  }
}
