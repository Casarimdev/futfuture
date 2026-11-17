import { needsSchoolOutline, pickOnColor } from '@futfuture/shared';
import { useMemo, type ReactNode } from 'react';
import type { Theme } from './theme';
import { ThemeContext, useTheme } from './ThemeProvider';

/** Opacidade do botão pressionado na cor da escola, que não tem uma versão mais forte. */
export const SCHOOL_PRESSED_OPACITY = 0.85;

const HEX_COLOR = /^#([0-9a-f]{3}|[0-9a-f]{6})$/i;

export function createSchoolTheme(base: Theme, schoolColor: string | null | undefined): Theme {
  // Cor inválida ou ausente: fica a cor padrão da escola do design/tokens.json.
  const school = schoolColor && HEX_COLOR.test(schoolColor) ? schoolColor : base.colors.school;
  const onSchool = pickOnColor(school);
  return {
    ...base,
    colors: {
      ...base.colors,
      school,
      onSchool,
      brand: school,
      brandStrong: school,
      onBrand: onSchool,
    },
    pressedOpacity: SCHOOL_PRESSED_OPACITY,
    // Cor clara (ex.: amarelo): o texto já fica legível (pickOnColor), mas o botão some sobre o
    // fundo branco; abaixo de 3:1 com surface-raised, ganha borda.
    schoolOutline: needsSchoolOutline(school, base.colors.surfaceRaised),
  };
}

interface SchoolThemeProviderProps {
  /** Cor escolhida pela escola, em #RRGGBB. */
  schoolColor: string | null | undefined;
  children: ReactNode;
}

/** Telas do responsável e do aluno: a cor da escola no lugar do azul do FUTFuture. */
export function SchoolThemeProvider({ schoolColor, children }: SchoolThemeProviderProps) {
  const base = useTheme();
  const theme = useMemo(() => createSchoolTheme(base, schoolColor), [base, schoolColor]);
  return <ThemeContext.Provider value={theme}>{children}</ThemeContext.Provider>;
}
