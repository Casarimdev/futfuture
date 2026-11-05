import { STUDENT_NAME_MAX } from '../student';

// Além das letras: espaço, hífen, apóstrofo (simples e tipográfico) e ponto ("João P. Silva").
const NAME_SEPARATORS = new Set([' ', '-', "'", '’', '.']);

/**
 * Letra: tem maiúscula e minúscula diferentes (cobre o alfabeto latino com acento, sem depender
 * de `\p{L}` no Hermes) ou é uma marca de acento solta (U+0300 a U+036F).
 */
function isLetter(ch: string): boolean {
  const code = ch.codePointAt(0) ?? 0;
  return ch.toLowerCase() !== ch.toUpperCase() || (code >= 0x300 && code <= 0x36f);
}

/** Sem espaço nas pontas e com os espaços repetidos (ou tabulações) juntados num só. */
export function cleanPersonName(value: string): string {
  return value.replace(/\s+/g, ' ').trim();
}

export type PersonNameProblem = 'missing' | 'invalid' | 'too_long';

/**
 * Nome de pessoa da importação: só letras, acentos, espaço, hífen, apóstrofo e ponto, começando
 * por letra. "Ana-Luísa D'Ávila" e "João P. Silva" valem; "Maria 2", "@joao" e "123" não.
 */
export function personNameProblem(value: string): PersonNameProblem | null {
  const name = cleanPersonName(value);
  if (name === '') return 'missing';
  if (name.length > STUDENT_NAME_MAX) return 'too_long';
  const chars = [...name];
  if (!isLetter(chars[0]!)) return 'invalid';
  for (const ch of chars) {
    if (!isLetter(ch) && !NAME_SEPARATORS.has(ch)) return 'invalid';
  }
  return null;
}

export function isValidPersonName(value: string): boolean {
  return personNameProblem(value) === null;
}
