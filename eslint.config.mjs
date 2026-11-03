import js from '@eslint/js';
import prettier from 'eslint-config-prettier';
import reactHooks from 'eslint-plugin-react-hooks';
import globals from 'globals';
import tseslint from 'typescript-eslint';

// Cor hexadecimal escrita direto no código ("#1D4ED8", "#fff"). Fora do tema, use as cores de useTheme().
// Sem vírgula no regex: o seletor do ESLint (esquery) usa vírgula para separar seletores.
const hexColor = '/#([0-9a-f]{8}|[0-9a-f]{6}|[0-9a-f]{3}[0-9a-f]?)\\b/i';
const noHexMessage = 'Use uma cor do tema (apps/app/src/theme), não cor hexadecimal direta.';

export default tseslint.config(
  {
    ignores: [
      '**/node_modules/**',
      '**/dist/**',
      '**/.expo/**',
      '**/web-build/**',
      '**/coverage/**',
      'apps/app/expo-env.d.ts',
      'supabase/.temp/**',
    ],
  },
  js.configs.recommended,
  ...tseslint.configs.recommended,
  {
    languageOptions: {
      globals: { ...globals.node },
    },
    rules: {
      '@typescript-eslint/no-explicit-any': 'error',
    },
  },
  {
    files: ['apps/app/**/*.{ts,tsx}'],
    languageOptions: {
      globals: { ...globals.browser, ...globals.jest },
    },
  },
  {
    files: ['apps/app/**/*.{ts,tsx}'],
    ...reactHooks.configs.flat.recommended,
    rules: {
      ...reactHooks.configs.flat.recommended.rules,
      // aviso passa no CI sem ninguém ver; dependência faltando em hook é bug
      'react-hooks/exhaustive-deps': 'error',
    },
  },
  {
    files: ['apps/app/**/*.{ts,tsx,js,mjs,cjs}'],
    // O tema é o único lugar com hex; o gerador lê o design/tokens.json; o app.json é configuração do Expo.
    ignores: ['apps/app/src/theme/**', 'apps/app/scripts/**', 'apps/app/app.json'],
    rules: {
      'no-restricted-syntax': [
        'error',
        { selector: `Literal[value=${hexColor}]`, message: noHexMessage },
        { selector: `TemplateElement[value.raw=${hexColor}]`, message: noHexMessage },
      ],
    },
  },
  prettier,
);
