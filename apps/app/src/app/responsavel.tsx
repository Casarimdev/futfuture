import { fetchGuardianPage } from '../guardianPage/api';
import { GuardianPageView } from '../guardianPage/GuardianPageView';
import { useGuardianPage } from '../guardianPage/useGuardianPage';

/**
 * Página do responsável (tarefa 17), aberta pelo link pessoal `/responsavel#<token>`. Fora dos
 * guardas do app: sem login, sem a abertura do FUTFuture e sem o cliente do Supabase.
 */
export default function GuardianPageRoute() {
  const { state, retry } = useGuardianPage(fetchGuardianPage);
  return <GuardianPageView state={state} onRetry={retry} />;
}
