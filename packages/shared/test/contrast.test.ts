import { describe, expect, it } from 'vitest';
import tokens from '../../../design/tokens.json';
import { contrastRatio, INK, pickOnColor, WHITE } from '../src';

describe('contrastRatio', () => {
  it('dá 21 entre preto e branco e 1 entre cores iguais', () => {
    expect(contrastRatio('#000000', '#FFFFFF')).toBeCloseTo(21);
    expect(contrastRatio('#1D4ED8', '#1D4ED8')).toBeCloseTo(1);
  });

  it('não depende da ordem e aceita #RGB', () => {
    expect(contrastRatio('#fff', '#000')).toBeCloseTo(contrastRatio('#000000', '#ffffff'));
  });

  it('recusa cor inválida', () => {
    expect(() => contrastRatio('azul', '#FFFFFF')).toThrow(RangeError);
  });
});

describe('pickOnColor', () => {
  it('devolve ink para uma cor clara', () => {
    expect(pickOnColor('#FACC15')).toBe(INK);
  });

  it('devolve branco para uma cor escura', () => {
    expect(pickOnColor('#1D4ED8')).toBe(WHITE);
  });

  it('escolhe o de maior contraste numa cor média', () => {
    // #808080 não dá 4,5:1 com nenhum dos dois; ink fica mais perto (≈4,5 contra ≈3,9 do branco)
    expect(pickOnColor('#808080')).toBe(INK);
    expect(contrastRatio('#808080', INK)).toBeGreaterThan(contrastRatio('#808080', WHITE));
  });

  it('nunca escolhe o de menor contraste', () => {
    for (const color of [
      '#808080',
      '#767676',
      '#777777',
      '#6B7280',
      '#9CA3AF',
      '#1D4ED8',
      '#FACC15',
    ]) {
      const other = pickOnColor(color) === WHITE ? INK : WHITE;
      expect(contrastRatio(color, pickOnColor(color))).toBeGreaterThanOrEqual(
        contrastRatio(color, other),
      );
    }
  });

  it('garante 4,5:1 com o texto escolhido', () => {
    for (const color of [
      '#FACC15',
      '#1D4ED8',
      '#16A34A',
      '#DC2626',
      '#F97316',
      '#000000',
      '#FFFFFF',
    ]) {
      expect(contrastRatio(color, pickOnColor(color))).toBeGreaterThanOrEqual(4.5);
    }
  });

  it('usa o mesmo ink do design/tokens.json', () => {
    const ink = tokens.color.tokens.find((t) => t.name === 'ink');
    expect(ink?.value.light).toBe(INK);
  });
});
