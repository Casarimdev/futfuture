import type { Href, useRouter } from 'expo-router';

/**
 * Depois de salvar ou arquivar: volta para a tela anterior, ou abre `fallbackHref` se a tela
 * veio de um link direto (sem tela anterior).
 */
export function backTo(router: ReturnType<typeof useRouter>, fallbackHref: Href) {
  if (router.canGoBack()) {
    router.back();
  } else {
    router.replace(fallbackHref);
  }
}
