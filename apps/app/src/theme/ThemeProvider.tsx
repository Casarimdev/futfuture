import { createContext, useContext, useMemo, type ReactNode } from 'react';
import { createTheme, type ColorScheme, type Theme } from './theme';

export const ThemeContext = createContext<Theme>(createTheme('light'));

interface ThemeProviderProps {
  /** Claro é o padrão; escuro só por escolha do usuário. */
  scheme?: ColorScheme;
  children: ReactNode;
}

export function ThemeProvider({ scheme = 'light', children }: ThemeProviderProps) {
  const theme = useMemo(() => createTheme(scheme), [scheme]);
  return <ThemeContext.Provider value={theme}>{children}</ThemeContext.Provider>;
}

export function useTheme(): Theme {
  return useContext(ThemeContext);
}
