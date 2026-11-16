import { useAuth } from '../../../auth/AuthProvider';
import { RequirePermission } from '../../../auth/RequirePermission';
import { NotificationFailuresView } from '../../../finance/NotificationFailures';

/**
 * Quem não recebeu a última mensagem automática (tarefa 14): só dono e admin. O coach, por link
 * direto, vê o aviso e nada é lido. Quem decide de verdade é o banco.
 */
export default function NotificationFailuresRoute() {
  const { school } = useAuth();
  return (
    <RequirePermission
      permission="viewFinance"
      title="Quem não recebeu"
      action="ver o financeiro"
      fallbackHref="/inicio"
      fallbackLabel="o início"
    >
      {school ? <NotificationFailuresView school={school} /> : null}
    </RequirePermission>
  );
}
