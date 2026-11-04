import { describe, expect, it } from 'vitest';
import { formatPhoneInput, formatStateInput, toBrazilE164 } from '../src';

/** Digita um caractere por vez, como no teclado. */
function type(text: string, start = ''): string {
  let value = start;
  for (const char of text) value = formatPhoneInput(value + char, value);
  return value;
}

/** Apaga o caractere na posição `index` do texto mostrado. */
function deleteAt(value: string, index: number): string {
  return formatPhoneInput(value.slice(0, index) + value.slice(index + 1), value);
}

describe('formatPhoneInput', () => {
  it('celular digitado → (12) 99123-4567', () => {
    expect(type('12991234567')).toBe('(12) 99123-4567');
  });

  it('fixo digitado → (12) 3123-4567', () => {
    expect(type('1231234567')).toBe('(12) 3123-4567');
  });

  it.each([
    ['1', '(1'],
    ['12', '(12'],
    ['129', '(12) 9'],
    ['129912', '(12) 9912'],
    ['1299123', '(12) 9912-3'],
    ['1299123456', '(12) 9912-3456'],
    ['12991234567', '(12) 99123-4567'],
  ])('enquanto digita %s → %s', (digits, expected) => {
    expect(type(digits)).toBe(expected);
  });

  it('não passa de 11 dígitos', () => {
    expect(type('129912345678')).toBe('(12) 99123-4567');
    expect(formatPhoneInput('(12) 99123-45678', '(12) 99123-4567')).toBe('(12) 99123-4567');
  });

  it.each([
    ['+55 12 99123-4567', '(12) 99123-4567'],
    ['+5512991234567', '(12) 99123-4567'],
    ['55 12 99123 4567', '(12) 99123-4567'],
    ['012 3123-4567', '(12) 3123-4567'],
    ['12 99123-4567', '(12) 99123-4567'],
    // DDD 55 (RS) sem o código do país
    ['(55) 99123-4567', '(55) 99123-4567'],
  ])('colar %s → %s', (pasted, expected) => {
    expect(formatPhoneInput(pasted, '')).toBe(expected);
  });

  it('digitar +55 antes do número também funciona', () => {
    expect(type('+5512991234567')).toBe('(12) 99123-4567');
  });

  it('apagar um dígito no meio reformata', () => {
    // apaga o primeiro "1" de 99123
    expect(deleteAt('(12) 99123-4567', 7)).toBe('(12) 9923-4567');
  });

  it('apagar o hífen no meio apaga o dígito antes dele', () => {
    expect(deleteAt('(12) 99123-4567', 10)).toBe('(12) 9912-4567');
  });

  it('apagar o espaço ou o parêntese apaga o dígito antes dele', () => {
    expect(deleteAt('(12) 99123-4567', 4)).toBe('(19) 9123-4567');
    expect(deleteAt('(12) 99123-4567', 3)).toBe('(19) 9123-4567');
  });

  it('apagar até o fim, de trás para frente, esvazia o campo', () => {
    let value = '(12) 99123-4567';
    while (value.length > 0) {
      const next = formatPhoneInput(value.slice(0, -1), value);
      expect(next.length).toBeLessThan(value.length);
      value = next;
    }
    expect(value).toBe('');
  });

  it('o texto mascarado vira E.164', () => {
    expect(toBrazilE164(type('12991234567'))).toBe('+5512991234567');
    expect(toBrazilE164(type('1231234567'))).toBe('+551231234567');
  });
});

describe('formatStateInput', () => {
  it.each([
    ['sp', 'SP'],
    ['Sp', 'SP'],
    [' rj ', 'RJ'],
    ['spx', 'SP'],
    ['s1', 'S'],
  ])('%s → %s', (input, expected) => {
    expect(formatStateInput(input)).toBe(expected);
  });
});
