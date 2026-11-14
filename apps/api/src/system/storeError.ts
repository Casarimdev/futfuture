/** Erro do banco reduzido ao que pode ir para o log: só códigos fixos. */
export class StoreError extends Error {
  constructor(readonly code: string) {
    super(code);
    this.name = 'StoreError';
  }
}

export interface DbError {
  code?: string;
  hint?: string;
}

/** Só `hint` (códigos fixos das nossas funções) ou SQLSTATE; `message` e `details` não. */
export function storeError(error: DbError): StoreError {
  const hint = error.hint && /^[a-z_]{1,40}$/.test(error.hint) ? error.hint : null;
  return new StoreError(hint ?? error.code ?? 'unknown');
}
