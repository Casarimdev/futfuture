import { FAKE_PROVIDER, FakePaymentProvider, MIN_SECRET_LENGTH } from './fakeProvider';
import type { PaymentProvider } from './provider';

/**
 * Provedor de pagamento do .env. Nesta fase só existe o fake (tarefa 11); o real entra na
 * tarefa 12, em sandbox. O fake nunca sobe em produção.
 */
export function createPaymentProvider(env: NodeJS.ProcessEnv = process.env): PaymentProvider {
  const name = env.PAYMENT_PROVIDER?.trim() ?? '';
  if (name !== FAKE_PROVIDER) {
    throw new Error(
      `PAYMENT_PROVIDER no .env da raiz precisa ser "${FAKE_PROVIDER}" (o provedor real entra na tarefa 12).`,
    );
  }
  if (env.NODE_ENV === 'production') {
    throw new Error('PAYMENT_PROVIDER=fake não pode ser usado em produção.');
  }
  const secret = env.PAYMENT_WEBHOOK_SECRET?.trim() ?? '';
  if (secret.length < MIN_SECRET_LENGTH) {
    throw new Error(
      `PAYMENT_WEBHOOK_SECRET no .env da raiz precisa ter pelo menos ${MIN_SECRET_LENGTH} caracteres ` +
        '(veja o .env.example para gerar um).',
    );
  }
  return new FakePaymentProvider(secret);
}
