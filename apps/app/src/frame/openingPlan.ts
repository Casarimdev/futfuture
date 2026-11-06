import { Platform } from 'react-native';

/**
 * Abertura animada (tarefa 29, decisão do Lucas em 06/11): aparece toda vez que o site ou o app
 * abre, em paralelo com o carregamento.
 * - `full`: ~3 s, na primeira abertura da sessão (linhas, ícones, selo, nome, frase, barra);
 * - `short`: ~1,2 s, nas aberturas seguintes da mesma sessão (ex.: recarregar a página);
 * - `static`: "reduzir movimento" ligado; a marca parada, só enquanto carrega.
 */
export type OpeningVariant = 'full' | 'short' | 'static';

export function openingVariant(reducedMotion: boolean, seenThisSession: boolean): OpeningVariant {
  if (reducedMotion) return 'static';
  return seenThisSession ? 'short' : 'full';
}

/** A abertura sai quando o tempo dela acabou (ou a pessoa pulou) e o app terminou de carregar. */
export function openingFinished(timeDone: boolean, skipped: boolean, loading: boolean): boolean {
  return (timeDone || skipped) && !loading;
}

const SESSION_KEY = 'futfuture:abertura';
// No app instalado, a "sessão" é o processo: toda abertura a frio mostra a versão completa.
let seenInProcess = false;

function sessionStore(): Storage | null {
  if (Platform.OS !== 'web') return null;
  try {
    return typeof window !== 'undefined' ? window.sessionStorage : null;
  } catch {
    // Navegador que bloqueia o armazenamento: segue sem lembrar (versão completa).
    return null;
  }
}

/** Se a abertura já passou nesta sessão (aba do navegador ou processo do app). */
export function openingSeen(): boolean {
  const store = sessionStore();
  if (store) {
    try {
      return store.getItem(SESSION_KEY) === '1';
    } catch {
      return false;
    }
  }
  return seenInProcess;
}

export function markOpeningSeen() {
  seenInProcess = true;
  const store = sessionStore();
  try {
    store?.setItem(SESSION_KEY, '1');
  } catch {
    // Sem armazenamento: a próxima abertura volta a ser completa.
  }
}

/** Só para testes. */
export function resetOpeningSeen() {
  seenInProcess = false;
  try {
    sessionStore()?.removeItem(SESSION_KEY);
  } catch {
    // nada a limpar
  }
}

export interface Segment {
  start: number;
  duration: number;
}

export interface OpeningTimeline {
  total: number;
  /** Linhas do campo se desenhando (só na completa). */
  pitch: Segment | null;
  glow: Segment | null;
  /** Os 5 ícones entrando e se juntando no centro (só na completa). */
  icons: Segment[];
  badge: Segment;
  ring: Segment;
  letters: Segment[];
  tag: Segment;
  sub: Segment;
  bar: Segment;
  fill: Segment;
}

const LETTERS = 9; // "FUTFuture"

/**
 * Tempos da abertura, tirados de docs/design/landing/abertura.dc.html (em segundos lá) e
 * esticados para caber na duração do token (`motion-opening` ou `motion-opening-short`).
 */
export function openingTimeline(variant: OpeningVariant, totalMs: number): OpeningTimeline {
  if (variant === 'full') {
    // O desenho termina em 3,45 s (fim da barra); a escala leva ao total do token.
    const k = totalMs / 3450;
    const s = (start: number, duration: number): Segment => ({
      start: start * 1000 * k,
      duration: duration * 1000 * k,
    });
    return {
      total: totalMs,
      pitch: s(0, 1.4),
      glow: s(0, 2.6),
      icons: [0.25, 0.35, 0.45, 0.55, 0.65].map((start) => s(start, 1.5)),
      badge: s(1.55, 0.7),
      ring: s(1.75, 1),
      letters: Array.from({ length: LETTERS }, (_, i) => s(1.85 + i * 0.05, 0.45)),
      tag: s(2.45, 0.6),
      sub: s(2.6, 0.6),
      bar: s(2.5, 0.3),
      fill: s(2.55, 0.9),
    };
  }
  // Curta (e parada, que vai direto ao fim): selo, nome, frase e barra, sem os ícones.
  const k = totalMs / 1200;
  const s = (start: number, duration: number): Segment => ({
    start: start * k,
    duration: duration * k,
  });
  return {
    total: totalMs,
    pitch: null,
    glow: null,
    icons: [],
    badge: s(0, 450),
    ring: s(200, 700),
    letters: Array.from({ length: LETTERS }, (_, i) => s(250 + i * 30, 350)),
    tag: s(550, 400),
    sub: s(650, 400),
    bar: s(500, 200),
    fill: s(550, 650),
  };
}
