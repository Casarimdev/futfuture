// Cores de escola de exemplo para o catálogo de componentes (/dev/componentes). Só desenvolvimento.
export const sampleSchoolColors = {
  light: '#FACC15',
  dark: '#166534',
} as const;

/**
 * Cor da escola fictícia da landing pública ("Escolinha Craque", na página dos pais em miniatura).
 * É um dado de escola, como a cor que vem do banco: passa pelo SchoolThemeProvider.
 */
export const landingSampleSchoolColor = '#B91C1C';

/**
 * Cores de clube que o visitante pode experimentar na página dos pais em miniatura (landing).
 * Dados de escola de exemplo, como a cor que vem do banco.
 */
export const landingClubColors = [
  { name: 'vermelha', color: '#B91C1C' },
  { name: 'verde', color: '#166534' },
  { name: 'amarela', color: '#FACC15' },
  { name: 'preta', color: '#111827' },
  { name: 'azul', color: '#1D4ED8' },
] as const;
