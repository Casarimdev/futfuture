/** Telefone brasileiro sem o código do país: DDD + 8 ou 9 dígitos. */
export const PHONE_MAX_DIGITS = 11;

function onlyDigits(value: string): string {
  return value.replace(/\D/g, '');
}

/** Tira o `+55` (ou `55` quando sobra dígito) e o 0 de longa distância, e corta em 11 dígitos. */
function nationalDigits(value: string): string {
  let digits = onlyDigits(value);
  if (
    digits.startsWith('55') &&
    (value.trim().startsWith('+') || digits.length > PHONE_MAX_DIGITS)
  ) {
    digits = digits.slice(2);
  } else if (digits.startsWith('0')) {
    digits = digits.slice(1);
  }
  return digits.slice(0, PHONE_MAX_DIGITS);
}

/**
 * Se o usuário apagou só um caractere da máscara (parêntese, espaço, hífen), apaga o dígito
 * que vem antes dele. Sem isso, a máscara voltaria e o apagar pareceria não funcionar.
 */
function digitsAfterMaskDeletion(next: string, previous: string): string | null {
  if (next.length >= previous.length || onlyDigits(next) !== onlyDigits(previous)) {
    return null;
  }
  let index = 0;
  while (index < next.length && next[index] === previous[index]) index++;
  const before = onlyDigits(previous.slice(0, index));
  if (before.length === 0) return null;
  return before.slice(0, -1) + onlyDigits(previous.slice(index));
}

/**
 * Máscara do campo de telefone enquanto a pessoa digita: `(12) 99123-4567` (celular, 11
 * dígitos) ou `(12) 3123-4567` (fixo, 10). Aceita colar com `+55`. Nunca passa de 11 dígitos
 * nem termina num separador (senão o apagar travaria nele).
 *
 * @param next o texto que o campo acabou de receber
 * @param previous o texto que o campo mostrava antes (para tratar o apagar)
 */
export function formatPhoneInput(next: string, previous = ''): string {
  const digits = digitsAfterMaskDeletion(next, previous) ?? nationalDigits(next);
  if (digits.length === 0) return '';
  const ddd = digits.slice(0, 2);
  const number = digits.slice(2);
  if (number.length === 0) return `(${ddd}`;
  const split = number.length === 9 ? 5 : 4;
  const body = number.length > split ? `${number.slice(0, split)}-${number.slice(split)}` : number;
  return `(${ddd}) ${body}`;
}

/** Campo de estado: só letras, maiúsculas, no máximo 2. */
export function formatStateInput(value: string): string {
  return value
    .replace(/[^a-zA-Z]/g, '')
    .toUpperCase()
    .slice(0, 2);
}
