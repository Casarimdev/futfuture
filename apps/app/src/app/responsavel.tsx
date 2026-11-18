import { useCallback } from 'react';
import { fetchGuardianPage, postGuardianConsent } from '../guardianPage/api';
import { GuardianPageView } from '../guardianPage/GuardianPageView';
import { useGuardianPage } from '../guardianPage/useGuardianPage';

/**
 * Página do responsável (tarefa 17), aberta pelo link pessoal `/responsavel#<token>`. Fora dos
 * guardas do app: sem login, sem a abertura do FUTFuture e sem o cliente do Supabase.
 */
export default function GuardianPageRoute() {
  const { state, retry, token } = useGuardianPage(fetchGuardianPage);
  const sendConsent = useCallback(
    async (input: { termsVersion?: string; whatsapp?: boolean }) =>
      token ? postGuardianConsent(token, input) : ({ status: 'invalid' } as const),
    [token],
  );
  return <GuardianPageView state={state} onRetry={retry} onSendConsent={sendConsent} />;
}
