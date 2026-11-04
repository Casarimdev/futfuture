import { PASSWORD_RULE_MESSAGE } from './auth';

/** O que o Supabase Auth devolve num erro (`AuthError`): sem depender da biblioteca aqui. */
export interface AuthErrorLike {
  code?: string;
  status?: number;
  name?: string;
}

const messages: Record<string, string> = {
  invalid_credentials: 'E-mail ou senha não conferem. Confira e tente de novo.',
  user_already_exists:
    'Já existe uma conta com esse e-mail. Toque em "Entrar" ou recupere a senha.',
  email_exists: 'Já existe uma conta com esse e-mail. Toque em "Entrar" ou recupere a senha.',
  // A senha não segue a regra do painel (tamanho, letras e números): a mesma dica do campo.
  weak_password: PASSWORD_RULE_MESSAGE,
  same_password: 'A nova senha precisa ser diferente da anterior.',
  email_not_confirmed: 'Falta confirmar seu e-mail. Digite o código que enviamos.',
  otp_expired: 'Esse código não vale mais. Peça um novo e tente de novo.',
  email_address_invalid: 'Esse e-mail parece incompleto. Confira e tente de novo.',
  signup_disabled:
    'O cadastro de contas novas está fechado no momento. Fale com o suporte do FUTFuture.',
  over_email_send_rate_limit:
    'Já enviamos vários e-mails em pouco tempo. Espere alguns minutos e tente de novo.',
  over_request_rate_limit: 'Muitas tentativas seguidas. Espere um minuto e tente de novo.',
  user_banned: 'Essa conta está bloqueada. Fale com o suporte do FUTFuture.',
};

export const NETWORK_ERROR_MESSAGE =
  'Não conseguimos falar com o servidor. Confira sua internet e tente de novo.';

export const UNKNOWN_ERROR_MESSAGE = 'Algo deu errado do nosso lado. Tente de novo em instantes.';

/** Traduz um erro do Supabase Auth numa frase para o dono: o que houve e como resolver. */
export function authErrorMessage(error: AuthErrorLike): string {
  if (error.code && error.code in messages) {
    return messages[error.code] as string;
  }
  // AuthRetryableFetchError: a requisição não chegou ao servidor (sem internet, servidor fora).
  if (error.name === 'AuthRetryableFetchError' || error.status === 0) {
    return NETWORK_ERROR_MESSAGE;
  }
  if (error.status === 429) {
    return messages.over_request_rate_limit as string;
  }
  return UNKNOWN_ERROR_MESSAGE;
}

/**
 * Erros que podem aparecer depois de "Enviar código" em "Esqueci a senha". Qualquer outro
 * vira a mensagem neutra, para não revelar se existe conta com o e-mail.
 */
export function isPasswordResetDeliveryError(error: AuthErrorLike): boolean {
  return (
    error.code === 'over_email_send_rate_limit' ||
    error.code === 'over_request_rate_limit' ||
    error.status === 429 ||
    error.name === 'AuthRetryableFetchError' ||
    error.status === 0
  );
}

export const PASSWORD_RESET_SENT_MESSAGE =
  'Se existir uma conta com esse e-mail, enviamos um código. Confira a caixa de entrada e o spam.';
