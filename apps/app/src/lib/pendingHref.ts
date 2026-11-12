/**
 * Endereço pedido (link direto ou recarregar a página) enquanto o app ainda confere a sessão e a
 * escola. A porta de entrada ("/") leva para ele quando a pessoa tiver acesso. Só caminho e
 * query (ex.: "/alunos?turma=..."), em memória.
 */
let pending: string | null = null;

export function setPendingHref(href: string) {
  pending = href;
}

export function getPendingHref(): string | null {
  return pending;
}

/** Há um convite esperando a pessoa entrar (tela /convite/{token}). */
export function hasPendingInvite(): boolean {
  return pending?.startsWith('/convite/') ?? false;
}

/** Cada endereço pedido é usado uma vez só; sair da conta também esquece. */
export function clearPendingHref() {
  pending = null;
}
