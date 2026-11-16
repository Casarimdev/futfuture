import { NOTIFICATION_CHANNELS, type NotificationChannel } from '@futfuture/shared';
import { FAKE_SENDER, FakeNotificationSender } from './fakeSender';
import type { NotificationSender } from './sender';

/**
 * Envio de mensagens do .env. Nesta fase só existe o fake (tarefa 14); o provedor real de
 * WhatsApp e e-mail entra quando for escolhido. O fake nunca sobe em produção.
 * NOTIFICATION_FAKE_FAIL (só dev): canais em que o fake falha, separados por vírgula.
 */
export function createNotificationSender(env: NodeJS.ProcessEnv = process.env): NotificationSender {
  const name = env.NOTIFICATION_SENDER?.trim() ?? '';
  if (name !== FAKE_SENDER) {
    throw new Error(
      `Configuração: NOTIFICATION_SENDER no .env da raiz precisa ser "${FAKE_SENDER}" (o provedor real entra depois).`,
    );
  }
  if (env.NODE_ENV === 'production') {
    throw new Error('Configuração: NOTIFICATION_SENDER=fake não pode ser usado em produção.');
  }
  const failChannels: NotificationChannel[] = [];
  for (const part of (env.NOTIFICATION_FAKE_FAIL ?? '').split(',')) {
    const channel = part.trim();
    if (!channel) continue;
    if (!(NOTIFICATION_CHANNELS as readonly string[]).includes(channel)) {
      throw new Error(
        'Configuração: NOTIFICATION_FAKE_FAIL no .env aceita só "whatsapp", "email" ou os dois separados por vírgula.',
      );
    }
    failChannels.push(channel as NotificationChannel);
  }
  return new FakeNotificationSender({ failChannels });
}
