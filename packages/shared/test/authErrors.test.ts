import { describe, expect, it } from 'vitest';
import {
  authErrorMessage,
  PASSWORD_RULE_MESSAGE,
  isPasswordResetDeliveryError,
  NETWORK_ERROR_MESSAGE,
  UNKNOWN_ERROR_MESSAGE,
} from '../src';

describe('authErrorMessage', () => {
  it('traduz e-mail ou senha errados', () => {
    expect(authErrorMessage({ code: 'invalid_credentials', status: 400 })).toBe(
      'E-mail ou senha não conferem. Confira e tente de novo.',
    );
  });

  it.each([
    'user_already_exists',
    'email_exists',
    'weak_password',
    'email_not_confirmed',
    'otp_expired',
    'over_email_send_rate_limit',
    'over_request_rate_limit',
  ])('tem mensagem própria para %s', (code) => {
    const message = authErrorMessage({ code });
    expect(message).not.toBe(UNKNOWN_ERROR_MESSAGE);
    expect(message).not.toMatch(/token|webhook|jwt|otp/i);
  });

  it('senha fraca recusada pelo Supabase vira a mesma dica do campo', () => {
    expect(authErrorMessage({ code: 'weak_password', status: 422 })).toBe(PASSWORD_RULE_MESSAGE);
  });

  it('reconhece falta de internet', () => {
    expect(authErrorMessage({ name: 'AuthRetryableFetchError', status: 0 })).toBe(
      NETWORK_ERROR_MESSAGE,
    );
  });

  it('trata 429 sem código como excesso de tentativas', () => {
    expect(authErrorMessage({ status: 429 })).toMatch(/Espere/);
  });

  it('usa uma mensagem genérica para o resto', () => {
    expect(authErrorMessage({ code: 'unexpected_failure', status: 500 })).toBe(
      UNKNOWN_ERROR_MESSAGE,
    );
    expect(authErrorMessage({})).toBe(UNKNOWN_ERROR_MESSAGE);
  });
});

describe('isPasswordResetDeliveryError', () => {
  it('só deixa passar falta de internet e limite de envio', () => {
    expect(isPasswordResetDeliveryError({ code: 'over_email_send_rate_limit' })).toBe(true);
    expect(isPasswordResetDeliveryError({ name: 'AuthRetryableFetchError', status: 0 })).toBe(true);
    expect(isPasswordResetDeliveryError({ code: 'user_not_found', status: 400 })).toBe(false);
    expect(isPasswordResetDeliveryError({ code: 'unexpected_failure', status: 500 })).toBe(false);
  });
});
