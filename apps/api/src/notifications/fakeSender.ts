import type { NotificationChannel } from '@futfuture/shared';
import { NotificationSendError, type NotificationSender, type OutgoingMessage } from './sender';

export const FAKE_SENDER = 'fake';

/** Mensagens guardadas no máximo (o servidor de dev fica de pé por dias). */
const KEEP_LAST = 100;

/**
 * Envio de mentira: não manda nada a ninguém e não imprime texto nem destino (o log fica só com
 * ids, no job). Guarda as últimas mensagens em memória para os testes. `failChannels` faz o
 * envio falhar no canal, para ver o painel "quem não recebeu" no teste manual.
 */
export class FakeNotificationSender implements NotificationSender {
  readonly name = FAKE_SENDER;
  readonly sent: OutgoingMessage[] = [];

  constructor(private readonly options: { failChannels?: readonly NotificationChannel[] } = {}) {}

  async send(message: OutgoingMessage): Promise<void> {
    if (this.options.failChannels?.includes(message.channel)) {
      throw new NotificationSendError('fake_failure');
    }
    this.sent.push({ ...message });
    if (this.sent.length > KEEP_LAST) this.sent.splice(0, this.sent.length - KEEP_LAST);
  }
}
