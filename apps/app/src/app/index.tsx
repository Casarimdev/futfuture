import { Redirect } from 'expo-router';
import { useAuth } from '../auth/AuthProvider';

/** Porta de entrada ("/"): manda cada um para a sua tela. Fora dos guardas de propósito. */
export default function EntryRoute() {
  const { initializing, session, schoolPending, hasSchool } = useAuth();
  // Ainda abrindo (o layout cobre a tela): espera para não passar pela tela de entrar.
  if (initializing || (session && schoolPending)) {
    return null;
  }
  if (!session) {
    return <Redirect href="/entrar" />;
  }
  return <Redirect href={hasSchool ? '/inicio' : '/onboarding'} />;
}
