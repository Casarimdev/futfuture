import { useCallback, useEffect, useState } from 'react';
import { Platform } from 'react-native';

/**
 * Anel de foco só quando o foco vem do teclado (o `:focus-visible` do navegador).
 * Na web, o clique também dá foco ao botão; sem isso o anel aparecia depois de cada clique.
 * Guardamos qual foi a última interação: tecla → teclado; ponteiro (mouse, toque) → ponteiro.
 * No celular, foco só chega por teclado físico ou acessibilidade, então o anel sempre aparece.
 */
type Modality = 'keyboard' | 'pointer';

// Antes de qualquer interação, o foco veio de Tab ou de código: vale como teclado.
let modality: Modality = 'keyboard';
let installedOn: EventTarget | null = null;

const toKeyboard = () => {
  modality = 'keyboard';
};
const toPointer = () => {
  modality = 'pointer';
};

/** Escuta teclado e ponteiro em `target` (o `document`, na web). Exportado para os testes. */
export function installInputModality(target: EventTarget) {
  if (installedOn === target) return;
  if (installedOn) {
    installedOn.removeEventListener('keydown', toKeyboard, true);
    installedOn.removeEventListener('pointerdown', toPointer, true);
    installedOn.removeEventListener('mousedown', toPointer, true);
    installedOn.removeEventListener('touchstart', toPointer, true);
  }
  modality = 'keyboard';
  installedOn = target;
  // Na captura: vale mesmo que algum componente pare a propagação.
  target.addEventListener('keydown', toKeyboard, true);
  target.addEventListener('pointerdown', toPointer, true);
  target.addEventListener('mousedown', toPointer, true);
  target.addEventListener('touchstart', toPointer, true);
}

export function focusCameFromKeyboard(): boolean {
  if (Platform.OS !== 'web') return true;
  return modality === 'keyboard';
}

interface FocusVisible {
  /** Ligue o anel (`focusRing`) com isto. */
  focusVisible: boolean;
  onFocus: () => void;
  onBlur: () => void;
}

export function useFocusVisible(): FocusVisible {
  const [focusVisible, setFocusVisible] = useState(false);
  useEffect(() => {
    if (Platform.OS === 'web' && typeof document !== 'undefined') {
      installInputModality(document);
    }
  }, []);
  const onFocus = useCallback(() => setFocusVisible(focusCameFromKeyboard()), []);
  const onBlur = useCallback(() => setFocusVisible(false), []);
  return { focusVisible, onFocus, onBlur };
}
