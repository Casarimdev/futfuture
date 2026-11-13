import { useLocalSearchParams } from 'expo-router';
import { useAuth } from '../../../auth/AuthProvider';
import { RequirePermission } from '../../../auth/RequirePermission';
import { InvoiceView } from '../../../finance/InvoiceView';

/** Uma cobrança: só dono e admin (o coach vê o aviso, sem ler nada). */
export default function InvoiceRoute() {
  const { school } = useAuth();
  const { id } = useLocalSearchParams<{ id: string }>();
  return (
    <RequirePermission
      permission="viewFinance"
      title="Cobrança"
      action="ver o financeiro"
      fallbackHref="/inicio"
      fallbackLabel="o início"
    >
      {school ? <InvoiceView school={school} invoiceId={id} /> : null}
    </RequirePermission>
  );
}
