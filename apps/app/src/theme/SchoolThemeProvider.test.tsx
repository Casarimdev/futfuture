import { render, screen } from '@testing-library/react-native';
import { Text } from 'react-native';
import { createTheme } from './theme';
import {
  createSchoolTheme,
  SchoolThemeProvider,
  SCHOOL_PRESSED_OPACITY,
} from './SchoolThemeProvider';
import { ThemeProvider, useTheme } from './ThemeProvider';

const INK = createTheme('light').colors.ink;

function Probe() {
  const { colors } = useTheme();
  return <Text>{`${colors.brand} ${colors.onBrand}`}</Text>;
}

describe('createSchoolTheme', () => {
  it('troca brand pela cor da escola e usa ink sobre cor clara', () => {
    const theme = createSchoolTheme(createTheme('light'), '#FACC15');
    expect(theme.colors.brand).toBe('#FACC15');
    expect(theme.colors.brandStrong).toBe('#FACC15');
    expect(theme.colors.onBrand).toBe(INK);
    expect(theme.colors.onSchool).toBe(INK);
    expect(theme.pressedOpacity).toBe(SCHOOL_PRESSED_OPACITY);
  });

  it('usa branco sobre cor escura', () => {
    const theme = createSchoolTheme(createTheme('light'), '#1D4ED8');
    expect(theme.colors.onBrand).toBe('#FFFFFF');
  });

  it('cai na cor padrão da escola se a cor for inválida', () => {
    const base = createTheme('light');
    expect(createSchoolTheme(base, 'azul').colors.brand).toBe(base.colors.school);
    expect(createSchoolTheme(base, null).colors.brand).toBe(base.colors.school);
  });

  it('não mexe nas outras cores', () => {
    const base = createTheme('dark');
    const theme = createSchoolTheme(base, '#FACC15');
    expect(theme.colors.surface).toBe(base.colors.surface);
    expect(theme.colors.success).toBe(base.colors.success);
  });
});

describe('SchoolThemeProvider', () => {
  it('entrega o tema da escola para os filhos', async () => {
    await render(
      <ThemeProvider>
        <SchoolThemeProvider schoolColor="#FACC15">
          <Probe />
        </SchoolThemeProvider>
      </ThemeProvider>,
    );
    expect(screen.getByText(`#FACC15 ${INK}`)).toBeOnTheScreen();
  });

  it('sem provider da escola, fica o azul do FUTFuture', async () => {
    await render(
      <ThemeProvider>
        <Probe />
      </ThemeProvider>,
    );
    expect(screen.getByText('#1D4ED8 #FFFFFF')).toBeOnTheScreen();
  });
});
