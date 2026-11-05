// Arquivo gerado por scripts/generate-theme.mjs a partir de design/tokens.json. Não edite à mão.
// Para mudar um valor, edite design/tokens.json e rode: pnpm --filter @futfuture/app theme:generate

export const colors = {
  light: {
    brand: '#1D4ED8',
    brandStrong: '#1E40AF',
    onBrand: '#FFFFFF',
    brandTint: '#DBEAFE',
    ink: '#0F172A',
    inkMuted: '#475569',
    surface: '#F4F6FA',
    surfaceRaised: '#FFFFFF',
    border: '#E2E8F0',
    borderStrong: '#64748B',
    focus: '#1D4ED8',
    school: '#1D4ED8',
    onSchool: '#FFFFFF',
    streak: '#EA580C',
    streakText: '#C2410C',
    success: '#15803D',
    successTint: '#DCFCE7',
    warning: '#B45309',
    warningTint: '#FEF3C7',
    danger: '#B91C1C',
    dangerTint: '#FEE2E2',
    frame: '#0B1220',
    onFrame: '#FFFFFF',
    onFrameMuted: '#CBD5E1',
    frameAccent: '#93C5FD',
    frameLine: 'rgba(255,255,255,.18)',
    frameSuccess: '#22C55E',
    frameRaised: 'rgba(255,255,255,.06)',
    framePattern: 'rgba(96,165,250,.14)',
    brandBright: '#2563EB',
    brandRing: 'rgba(96,165,250,.35)',
  },
  dark: {
    brand: '#60A5FA',
    brandStrong: '#93C5FD',
    onBrand: '#0B1220',
    brandTint: '#172554',
    ink: '#F1F5F9',
    inkMuted: '#94A3B8',
    surface: '#0B1220',
    surfaceRaised: '#111A2E',
    border: '#24324D',
    borderStrong: '#64748B',
    focus: '#93C5FD',
    school: '#1D4ED8',
    onSchool: '#FFFFFF',
    streak: '#FB923C',
    streakText: '#FDBA74',
    success: '#4ADE80',
    successTint: '#052E16',
    warning: '#FBBF24',
    warningTint: '#422006',
    danger: '#F87171',
    dangerTint: '#450A0A',
    frame: '#0B1220',
    onFrame: '#FFFFFF',
    onFrameMuted: '#CBD5E1',
    frameAccent: '#93C5FD',
    frameLine: 'rgba(255,255,255,.18)',
    frameSuccess: '#22C55E',
    frameRaised: 'rgba(255,255,255,.06)',
    framePattern: 'rgba(96,165,250,.14)',
    brandBright: '#2563EB',
    brandRing: 'rgba(96,165,250,.35)',
  },
} as const;

export const space = {
  '1': 4,
  '2': 8,
  '3': 12,
  '4': 16,
  '5': 20,
  '6': 24,
  '8': 32,
  '10': 40,
  '16': 64,
} as const;

export const radius = { sm: 8, md: 12, lg: 16, pill: 999 } as const;

export const size = {
  touch: 44,
  button: 52,
  icon: 24,
  contentMax: 480,
  formMax: 720,
  pageMax: 1216,
  popover: 320,
  sidebar: 248,
  wideMin: 768,
} as const;

export const shadow = {
  card: '0 1px 2px rgba(15,23,42,.06), 0 10px 28px rgba(15,23,42,.08)',
  cardHover: '0 2px 4px rgba(15,23,42,.06), 0 18px 40px rgba(15,23,42,.14)',
  buttonBrand: '0 8px 24px rgba(37,99,235,.45)',
  sheet: '0 -8px 24px rgba(15,23,42,.08)',
  popover: '0 2px 6px rgba(15,23,42,.10), 0 24px 48px rgba(15,23,42,.24)',
} as const;

/** Durações em milissegundos. */
export const motion = {
  press: 120,
  rowHover: 150,
  hover: 200,
  chipIn: 250,
  progress: 1000,
  pulse: 1600,
  fieldLines: 40000,
} as const;

export const typeScale = {
  displayXl: { family: 'display', fontSize: 44, lineHeight: 44, fontWeight: 700 },
  displayLg: { family: 'display', fontSize: 36, lineHeight: 38, fontWeight: 700 },
  displayMd: { family: 'display', fontSize: 28, lineHeight: 30, fontWeight: 700 },
  title: { family: 'sans', fontSize: 22, lineHeight: 28, fontWeight: 700 },
  heading: { family: 'sans', fontSize: 17, lineHeight: 24, fontWeight: 700 },
  body: { family: 'sans', fontSize: 16, lineHeight: 24, fontWeight: 400 },
  bodyStrong: { family: 'sans', fontSize: 16, lineHeight: 24, fontWeight: 600 },
  label: { family: 'sans', fontSize: 14, lineHeight: 20, fontWeight: 600 },
  caption: { family: 'sans', fontSize: 13, lineHeight: 18, fontWeight: 400 },
  micro: { family: 'sans', fontSize: 12, lineHeight: 16, fontWeight: 600 },
} as const;
