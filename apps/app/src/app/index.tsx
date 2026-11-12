import { Redirect, type Href } from 'expo-router';
import { useEffect } from 'react';
import { Platform } from 'react-native';
import { useAuth } from '../auth/AuthProvider';
import { Landing } from '../landing/Landing';
import { clearPendingHref, getPendingHref, hasPendingInvite } from '../lib/pendingHref';

/**
 * Porta de entrada ("/"): manda cada um para a sua tela. Fora dos guardas de propósito.
 * Sem sessão: na web, a landing pública (tarefa 29); no app instalado, direto no "Entrar".
 * Se a pessoa pediu uma tela (link direto, recarregar), volta para ela quando tiver acesso.
 */
export default function EntryRoute() {
  const { initializing, session, schoolPending, hasSchool } = useAuth();
  const settled = !initializing && session !== null && !schoolPending;

  // Destino decidido (escola ou onboarding): o endereço pedido já foi usado. Sem sessão, fica
  // guardado para depois do login. Limpa no efeito (e não no render) para valer o mesmo destino
  // se a tela renderizar de novo.
  useEffect(() => {
    if (settled) clearPendingHref();
  }, [settled]);

  // Ainda abrindo (o layout cobre a tela): espera para não passar pela tela de entrar.
  if (initializing || (session && schoolPending)) {
    return null;
  }
  if (!session) {
    return Platform.OS === 'web' ? <Landing /> : <Redirect href="/entrar" />;
  }
  // Quem entrou pelo link do convite volta para ele, mesmo sem escola (é o convite que dá a
  // escola). Com escola, a tela do convite explica por que não dá.
  if (hasPendingInvite()) {
    return <Redirect href={getPendingHref() as Href} />;
  }
  if (!hasSchool) {
    return <Redirect href="/onboarding" />;
  }
  // Só telas da escola são anotadas (ver src/app/_layout.tsx); endereço que não existe vai ao início.
  return <Redirect href={(getPendingHref() as Href | null) ?? '/inicio'} />;
}
