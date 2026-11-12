import { useEffect } from 'react';
import { BackHandler, Platform } from 'react-native';

/** Fecha no voltar do Android e no Esc da web (o BackHandler não existe na web). */
export function useDismiss(onClose: () => void): void {
  useEffect(() => {
    if (Platform.OS !== 'web') {
      const back = BackHandler.addEventListener('hardwareBackPress', () => {
        onClose();
        return true;
      });
      return () => back.remove();
    }
    if (typeof document === 'undefined') return undefined;
    function onKeyDown(event: KeyboardEvent) {
      if (event.key === 'Escape') onClose();
    }
    document.addEventListener('keydown', onKeyDown);
    return () => document.removeEventListener('keydown', onKeyDown);
  }, [onClose]);
}
