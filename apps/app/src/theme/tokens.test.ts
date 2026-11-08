import designTokens from '../../../../design/tokens.json';
import { contrastRatio } from '@futfuture/shared';
import { colors, motion, radius, shadow, size, space, typeScale } from './tokens';
import { typography } from './typography';

// Conferência independente do gerador: se alguém editar tokens.ts à mão ou esquecer de rodar
// `pnpm --filter @futfuture/app theme:generate` depois de mudar o JSON, este teste falha.
const camel = (name: string) => name.replace(/-([a-z0-9])/g, (_, c: string) => c.toUpperCase());
const px = (value: string) => Number(value.replace(/px$/, ''));

describe('tema x design/tokens.json', () => {
  it.each(designTokens.color.themes.map((t) => t.id as 'light' | 'dark'))(
    'cores do tema %s',
    (id) => {
      const expected = Object.fromEntries(
        designTokens.color.tokens.map((t) => [camel(t.name), t.value[id]]),
      );
      expect(colors[id]).toEqual(expected);
    },
  );

  it('espaçamentos, raios e tamanhos', () => {
    const scale = (tokens: { name: string; value: string }[], prefix: string) =>
      Object.fromEntries(tokens.map((t) => [camel(t.name.slice(prefix.length + 1)), px(t.value)]));
    expect(space).toEqual(scale(designTokens.spacing.tokens, 'space'));
    expect(radius).toEqual(scale(designTokens.radius.tokens, 'radius'));
    expect(size).toEqual(scale(designTokens.size.tokens, 'size'));
  });

  it('sombras e durações', () => {
    const named = (tokens: { name: string; value: string }[], prefix: string) =>
      Object.fromEntries(tokens.map((t) => [camel(t.name.slice(prefix.length + 1)), t.value]));
    expect(shadow).toEqual(named(designTokens.shadow.tokens, 'shadow'));
    const durations = named(designTokens.motion.tokens, 'motion');
    expect(motion).toEqual(
      Object.fromEntries(
        Object.entries(durations).map(([k, v]) => [k, Number(v.replace(/ms$/, ''))]),
      ),
    );
  });

  it('tipografia', () => {
    const expected = Object.fromEntries(
      designTokens.type.groups.flatMap((g) =>
        g.styles.map((s) => [
          camel(s.name),
          {
            family: g.family,
            fontSize: px(s.fontSize),
            lineHeight: px(s.lineHeight),
            fontWeight: s.fontWeight,
            ...('letterSpacing' in s && s.letterSpacing
              ? { letterSpacing: Number(s.letterSpacing.replace(/px$/, '')) }
              : {}),
          },
        ]),
      ),
    );
    expect(typeScale).toEqual(expected);
  });
});

describe('contraste da moldura (direção A)', () => {
  // Os tokens de frame são iguais nos dois temas; 4,5:1 é o mínimo para texto.
  it.each([
    ['onFrame', 'frame'],
    ['onFrameMuted', 'frame'],
    ['frameAccent', 'frame'],
    ['onBrand', 'brandBright'],
    ['onFrameSubtle', 'frame'],
    ['frameStreak', 'frame'],
    ['streakDeep', 'streakTint'],
    ['streakText', 'streakTint'],
    ['onFrame', 'deviceBezel'],
  ] as const)('%s sobre %s tem 4,5:1 ou mais', (fg, bg) => {
    expect(contrastRatio(colors.light[fg], colors.light[bg])).toBeGreaterThanOrEqual(4.5);
  });
});

describe('typography', () => {
  it('usa Barlow Condensed nos display-* e Inter no resto, no peso certo', () => {
    expect(typography.displayXl.style.fontFamily).toBe('BarlowCondensed_700Bold');
    expect(typography.body.style.fontFamily).toBe('Inter_400Regular');
    expect(typography.label.style.fontFamily).toBe('Inter_600SemiBold');
    expect(typography.title.style.fontFamily).toBe('Inter_700Bold');
  });

  it('limita o crescimento dos display-* a 1,3x e deixa o resto seguir o sistema', () => {
    expect(typography.displayXl.maxFontSizeMultiplier).toBe(1.3);
    expect(typography.displayLg.maxFontSizeMultiplier).toBe(1.3);
    expect(typography.displayMd.maxFontSizeMultiplier).toBe(1.3);
    expect(typography.body.maxFontSizeMultiplier).toBeUndefined();
  });
});
