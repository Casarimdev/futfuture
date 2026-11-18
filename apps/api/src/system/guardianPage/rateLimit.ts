// Limite de tentativas da página do responsável (tarefa 17), em memória, por IP.
//
// Duas contas, na mesma janela fixa (padrão: 15 minutos):
// - inválidos: depois de `maxInvalid` tokens inválidos, os inválidos seguintes recebem 429 até a
//   janela acabar. Token válido nunca é barrado por esta conta: muitos pais saem pela mesma
//   operadora (o mesmo IP), e quem tem o link certo já tem acesso (decisão do Lucas).
// - geral: depois de `maxRequests` pedidos (válidos ou não), 429. Protege o banco de enxurrada.
//
// O IP fica só aqui, em memória; nunca vai para o log. Com mais de uma instância da API, cada uma
// conta o seu (anotado na tarefa 25, junto com o trustProxy atrás de proxy).

export interface GuardianPageLimitOptions {
  windowMs?: number;
  maxInvalid?: number;
  maxRequests?: number;
  /** Quantos IPs guarda no máximo; os de janela vencida saem primeiro, depois os mais antigos. */
  maxKeys?: number;
  now?: () => number;
}

export const GUARDIAN_PAGE_LIMITS = {
  windowMs: 15 * 60 * 1000,
  maxInvalid: 30,
  maxRequests: 600,
  maxKeys: 10_000,
} as const;

interface Entry {
  windowStart: number;
  requests: number;
  invalid: number;
}

export class GuardianPageLimiter {
  private readonly entries = new Map<string, Entry>();
  private readonly windowMs: number;
  private readonly maxInvalid: number;
  private readonly maxRequests: number;
  private readonly maxKeys: number;
  private readonly now: () => number;

  constructor(options: GuardianPageLimitOptions = {}) {
    this.windowMs = options.windowMs ?? GUARDIAN_PAGE_LIMITS.windowMs;
    this.maxInvalid = options.maxInvalid ?? GUARDIAN_PAGE_LIMITS.maxInvalid;
    this.maxRequests = options.maxRequests ?? GUARDIAN_PAGE_LIMITS.maxRequests;
    this.maxKeys = options.maxKeys ?? GUARDIAN_PAGE_LIMITS.maxKeys;
    this.now = options.now ?? Date.now;
  }

  private entry(key: string): Entry {
    const now = this.now();
    let entry = this.entries.get(key);
    if (!entry || now - entry.windowStart >= this.windowMs) {
      entry = { windowStart: now, requests: 0, invalid: 0 };
      this.entries.delete(key);
      this.entries.set(key, entry);
      this.trim(now);
    }
    return entry;
  }

  private trim(now: number) {
    if (this.entries.size <= this.maxKeys) return;
    for (const [key, entry] of this.entries) {
      if (now - entry.windowStart >= this.windowMs) this.entries.delete(key);
    }
    // Map guarda a ordem de inserção: os primeiros são os de janela mais antiga.
    for (const key of this.entries.keys()) {
      if (this.entries.size <= this.maxKeys) break;
      this.entries.delete(key);
    }
  }

  /** Conta um pedido. `false`: passou do limite geral (429). */
  hit(key: string): boolean {
    const entry = this.entry(key);
    entry.requests += 1;
    return entry.requests <= this.maxRequests;
  }

  /** Um token inválido deste IP: `false` se já passou do limite (429), senão conta e devolve `true`. */
  invalid(key: string): boolean {
    const entry = this.entry(key);
    if (entry.invalid >= this.maxInvalid) return false;
    entry.invalid += 1;
    return true;
  }

  /** Segundos até a janela deste IP acabar (para o Retry-After). */
  retryAfterSeconds(key: string): number {
    const entry = this.entries.get(key);
    if (!entry) return 0;
    return Math.max(1, Math.ceil((entry.windowStart + this.windowMs - this.now()) / 1000));
  }

  /** Só para os testes. */
  get size(): number {
    return this.entries.size;
  }
}
