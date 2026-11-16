// Interface única do envio de mensagens (ver "Notificações" em docs/arquitetura.md). Nesta fase
// só existe o FakeNotificationSender; o provedor real de WhatsApp e e-mail entra depois.
// Nada aqui fala com o banco nem usa a service role.

import type { NotificationChannel } from '@futfuture/shared';

export interface OutgoingMessage {
  channel: NotificationChannel;
  /** Telefone E.164 (WhatsApp) ou e-mail. Nunca vai para log nem para o banco. */
  to: string;
  /** Só no e-mail. */
  subject?: string;
  text: string;
  /** Linha do notification_log; serve de chave de idempotência no provedor real. */
  notificationId: string;
}

/** O envio falhou. `code` é fixo e pode ir para o log. */
export class NotificationSendError extends Error {
  constructor(readonly code: string) {
    super(code);
    this.name = 'NotificationSendError';
  }
}

export interface NotificationSender {
  readonly name: string;
  /** Lança em falha (`NotificationSendError` ou qualquer erro). */
  send(message: OutgoingMessage): Promise<void>;
}
