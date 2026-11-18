import { tokenFromHash } from '@futfuture/shared';
import { useCallback, useEffect, useState } from 'react';
import { Platform } from 'react-native';
import type { FetchGuardianPage, GuardianPageLoad } from './api';

/** `refreshing`: a página já aberta continua na tela enquanto busca de novo ("Atualizar"). */
export type GuardianPageState =
  | { status: 'loading' }
  | Exclude<GuardianPageLoad, { status: 'ready' }>
  | (Extract<GuardianPageLoad, { status: 'ready' }> & { refreshing?: boolean });

/** O token do endereço (`#<token>`). Só existe na web; no app instalado não há fragmento. */
export function readHashToken(): string | null {
  if (Platform.OS !== 'web' || typeof window === 'undefined') return null;
  return tokenFromHash(window.location.hash);
}

/**
 * Lê o token do fragmento e busca a página. O token fica só na memória da tela e no endereço
 * (recarregar continua funcionando); nunca em storage. Abrir outro link na mesma aba (o
 * fragmento muda sem recarregar) busca de novo.
 */
export function useGuardianPage(fetchPage: FetchGuardianPage): {
  state: GuardianPageState;
  retry: () => void;
  /** O token do endereço (para o aceite dos termos); só em memória. */
  token: string | null;
} {
  const [token, setToken] = useState<string | null>(() => readHashToken());
  const [attempt, setAttempt] = useState(0);
  const [result, setResult] = useState<{ key: string; load: GuardianPageLoad } | null>(null);
  const key = `${token ?? ''}:${attempt}`;

  useEffect(() => {
    if (Platform.OS !== 'web' || typeof window === 'undefined') return;
    const onHash = () => setToken(readHashToken());
    window.addEventListener('hashchange', onHash);
    return () => window.removeEventListener('hashchange', onHash);
  }, []);

  useEffect(() => {
    if (!token) return;
    let active = true;
    void fetchPage(token).then((load) => {
      if (active) setResult({ key, load });
    });
    return () => {
      active = false;
    };
  }, [fetchPage, key, token]);

  const retry = useCallback(() => setAttempt((n) => n + 1), []);

  // Sem token no formato certo: a mesma tela do link que não vale, sem chamar a API.
  if (!token) return { state: { status: 'invalid' }, retry, token };
  if (result?.key !== key) {
    // Atualizando a mesma página: a que já está aberta fica na tela.
    const sameToken = result?.key.startsWith(`${token}:`) ?? false;
    if (sameToken && result?.load.status === 'ready') {
      return { state: { ...result.load, refreshing: true }, retry, token };
    }
    return { state: { status: 'loading' }, retry, token };
  }
  return { state: result.load, retry, token };
}
