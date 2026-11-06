import { describe, expect, it } from 'vitest';
import { BRL_SPACE, formatBRL } from '../src';

const nb = (text: string) => text.replace(' ', BRL_SPACE);

describe('formatBRL', () => {
  it('formata centavos em reais', () => {
    expect(formatBRL(15000)).toBe(nb('R$ 150,00'));
    expect(formatBRL(125000)).toBe(nb('R$ 1.250,00'));
    expect(formatBRL(5)).toBe(nb('R$ 0,05'));
    expect(formatBRL(0)).toBe(nb('R$ 0,00'));
  });

  it('formata valor negativo', () => {
    expect(formatBRL(-15000)).toBe(nb('-R$ 150,00'));
  });

  it('"R$" e o número nunca quebram de linha (espaço não separável)', () => {
    expect(formatBRL(15000)).toBe('R$ 150,00');
    expect(formatBRL(15000)).not.toContain(' ');
  });

  it('recusa valor que não é centavo inteiro', () => {
    expect(() => formatBRL(150.5)).toThrow(RangeError);
    expect(() => formatBRL(Number.NaN)).toThrow(RangeError);
  });
});
