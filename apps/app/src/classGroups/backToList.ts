import type { useRouter } from 'expo-router';

/** Depois de salvar ou arquivar: volta para a lista (ou abre a lista, se a tela veio de um link). */
export function backToList(router: ReturnType<typeof useRouter>) {
  if (router.canGoBack()) {
    router.back();
  } else {
    router.replace('/turmas');
  }
}
