import { useAuth } from '../../../auth/AuthProvider';
import { RequirePermission } from '../../../auth/RequirePermission';
import { FinanceView } from '../../../finance/FinanceView';

/**
 * Financeiro: só dono e admin. O coach não tem o item no menu e, por link direto, vê o aviso;
 * a tela de verdade nem monta (não lê cobrança nenhuma). Quem decide de verdade é o banco.
 */
export default function FinanceRoute() {
  const { school } = useAuth();
  return (
    <RequirePermission
      permission="viewFinance"
      title="Financeiro"
      action="ver o financeiro"
      fallbackHref="/inicio"
      fallbackLabel="o início"
    >
      {/* O grupo (app) só monta com escola; o if é para o TypeScript. */}
      {school ? <FinanceView school={school} /> : null}
    </RequirePermission>
  );
}
