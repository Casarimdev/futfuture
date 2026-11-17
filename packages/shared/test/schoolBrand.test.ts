import { describe, expect, it } from 'vitest';
import { WHITE } from '../src/contrast';
import {
  DEFAULT_SCHOOL_COLOR,
  SCHOOL_COLOR_PRESETS,
  SCHOOL_LOGO_MAX_BYTES,
  checkSchoolLogo,
  needsSchoolOutline,
  normalizeSchoolColor,
  schoolLogoPath,
} from '../src/schoolBrand';

describe('cor da escola', () => {
  it('as cores prontas são #RRGGBB, sem repetir, e o padrão é o azul', () => {
    const values = SCHOOL_COLOR_PRESETS.map((preset) => preset.value);
    for (const value of values) expect(value).toMatch(/^#[0-9A-F]{6}$/);
    expect(new Set(values).size).toBe(values.length);
    expect(DEFAULT_SCHOOL_COLOR).toBe('#1D4ED8');
  });

  it('normaliza o código digitado', () => {
    expect(normalizeSchoolColor('#facc15')).toBe('#FACC15');
    expect(normalizeSchoolColor(' facc15 ')).toBe('#FACC15');
    expect(normalizeSchoolColor('#fc0')).toBe('#FFCC00');
    for (const bad of ['', '#', '#12345', '#1234567', 'azul', '#GGGGGG']) {
      expect(normalizeSchoolColor(bad)).toBeNull();
    }
  });

  it('borda só para cor clara (abaixo de 3:1 com o fundo branco)', () => {
    expect(needsSchoolOutline('#FACC15', WHITE)).toBe(true);
    expect(needsSchoolOutline('#FFFFFF', WHITE)).toBe(true);
    expect(needsSchoolOutline('#1D4ED8', WHITE)).toBe(false);
    expect(needsSchoolOutline('#111827', WHITE)).toBe(false);
  });
});

describe('escudo', () => {
  it('aceita PNG, JPEG e WebP até 1 MB', () => {
    expect(checkSchoolLogo({ mimeType: 'image/png', size: 1000 })).toEqual({ type: 'image/png' });
    expect(checkSchoolLogo({ mimeType: 'IMAGE/JPEG', size: SCHOOL_LOGO_MAX_BYTES })).toEqual({
      type: 'image/jpeg',
    });
    expect(checkSchoolLogo({ mimeType: 'image/webp', size: 1 })).toEqual({ type: 'image/webp' });
  });

  it('recusa outro tipo, tamanho desconhecido e acima de 1 MB', () => {
    expect(checkSchoolLogo({ mimeType: 'image/svg+xml', size: 10 })).toHaveProperty('error');
    expect(checkSchoolLogo({ mimeType: null, size: 10 })).toHaveProperty('error');
    expect(checkSchoolLogo({ mimeType: 'image/png', size: null })).toHaveProperty('error');
    expect(checkSchoolLogo({ mimeType: 'image/png', size: SCHOOL_LOGO_MAX_BYTES + 1 })).toEqual({
      error: 'A imagem passa de 1 MB. Diminua e envie de novo.',
    });
  });

  it('o caminho é <escola>/<arquivo>.<ext>', () => {
    expect(
      schoolLogoPath(
        '11111111-1111-4111-8111-111111111111',
        '22222222-2222-4222-8222-222222222222',
        'image/jpeg',
      ),
    ).toBe('11111111-1111-4111-8111-111111111111/22222222-2222-4222-8222-222222222222.jpg');
  });
});
