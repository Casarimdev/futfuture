import { render } from '@testing-library/react-native';
import type { ReactElement } from 'react';
import { ThemeProvider, type ColorScheme } from '../src/theme';

export function renderWithTheme(ui: ReactElement, scheme: ColorScheme = 'light') {
  return render(<ThemeProvider scheme={scheme}>{ui}</ThemeProvider>);
}
