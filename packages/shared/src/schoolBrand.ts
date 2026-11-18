import { contrastRatio } from './contrast';

// Cor e escudo da escola (tarefa 17, bloco 4). A cor só aparece nas telas do responsável (e na
// prévia das Configurações do dono); nas telas do dono e do treinador vale o azul do FUTFuture.

/** Cores prontas da tela de Configurações (dados da escola, não do tema do app). */
export const SCHOOL_COLOR_PRESETS = [
  { name: 'Azul', value: '#1D4ED8' },
  { name: 'Azul-celeste', value: '#0EA5E9' },
  { name: 'Verde', value: '#15803D' },
  { name: 'Verde-escuro', value: '#14532D' },
  { name: 'Vermelho', value: '#B91C1C' },
  { name: 'Vinho', value: '#7F1D1D' },
  { name: 'Amarelo', value: '#FACC15' },
  { name: 'Preto', value: '#111827' },
  { name: 'Roxo', value: '#6D28D9' },
] as const;

/** O azul padrão: escolher ele é o mesmo que não ter cor (grava `null`). */
export const DEFAULT_SCHOOL_COLOR = SCHOOL_COLOR_PRESETS[0].value;

/**
 * Código digitado → `#RRGGBB` em maiúsculas, como o banco guarda (`^#[0-9A-Fa-f]{6}$`).
 * Aceita com ou sem "#" e o formato curto (#FC0). Inválido: `null`.
 */
export function normalizeSchoolColor(input: string): string | null {
  const match = /^#?([0-9a-f]{3}|[0-9a-f]{6})$/i.exec(input.trim());
  if (!match?.[1]) return null;
  const digits =
    match[1].length === 3 ? [...match[1]].map((digit) => digit + digit).join('') : match[1];
  return `#${digits.toUpperCase()}`;
}

/** Contraste mínimo entre a cor da escola e o fundo dos cartões para dispensar a borda. */
export const SCHOOL_OUTLINE_MIN_CONTRAST = 3;

/**
 * Cor clara demais (ex.: amarelo) some sobre o fundo branco: abaixo de 3:1 com `surface-raised`,
 * o botão principal e o cabeçalho da página ganham borda em `border-strong`.
 */
export function needsSchoolOutline(schoolColor: string, surfaceRaised: string): boolean {
  return contrastRatio(schoolColor, surfaceRaised) < SCHOOL_OUTLINE_MIN_CONTRAST;
}

/** Escudo: o que o Storage aceita (bucket `school-logos`). */
export const SCHOOL_LOGO_MAX_BYTES = 1024 * 1024;

export const SCHOOL_LOGO_TYPES = {
  'image/png': 'png',
  'image/jpeg': 'jpg',
  'image/webp': 'webp',
} as const;

export type SchoolLogoType = keyof typeof SCHOOL_LOGO_TYPES;

/** Caminho no bucket: `<id da escola>/<uuid>.<png|jpg|webp>` (o banco confere o mesmo formato). */
export function schoolLogoPath(schoolId: string, fileId: string, type: SchoolLogoType): string {
  return `${schoolId}/${fileId}.${SCHOOL_LOGO_TYPES[type]}`;
}

export const SCHOOL_BRAND_MESSAGES = {
  colorInvalid: 'Use um código de cor com 6 letras ou números, como #1D4ED8.',
  colorOutline:
    'Cor clara: na página dos pais, o botão e o topo ganham uma borda para aparecer no fundo branco.',
  colorSaved: 'Cor salva. A página dos pais já mostra a cor nova.',
  logoType: 'Use uma imagem PNG, JPG ou WebP.',
  logoTooLarge: 'A imagem passa de 1 MB. Diminua e envie de novo.',
  logoSaved: 'Escudo salvo. A página dos pais já mostra o escudo novo.',
  logoRemoved: 'Escudo removido. A página dos pais volta a mostrar as iniciais da escola.',
  forbidden: 'Só o dono da escola muda a cor e o escudo.',
  network: 'Sem conexão com a internet. Confira a conexão e tente de novo.',
  unknown: 'Não conseguimos salvar agora. Tente de novo em alguns minutos.',
} as const;

/** Arquivo escolhido para o escudo: o tipo dele, ou o erro para mostrar. */
export function checkSchoolLogo(file: {
  mimeType: string | null | undefined;
  size: number | null | undefined;
}): { type: SchoolLogoType } | { error: string } {
  const type = (file.mimeType ?? '').toLowerCase();
  if (!(type in SCHOOL_LOGO_TYPES)) return { error: SCHOOL_BRAND_MESSAGES.logoType };
  if (file.size == null || file.size > SCHOOL_LOGO_MAX_BYTES) {
    return { error: SCHOOL_BRAND_MESSAGES.logoTooLarge };
  }
  return { type: type as SchoolLogoType };
}
