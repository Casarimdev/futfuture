import { RequirePermission } from '../../auth/RequirePermission';
import { useAuth } from '../../auth/AuthProvider';
import { SchoolSettingsView } from '../../settings/SchoolSettingsView';

/** Configurações (cor e escudo da página dos pais): só o owner. Admin e coach veem o aviso. */
export default function SettingsRoute() {
  const { school } = useAuth();
  return (
    <RequirePermission
      permission="editSchool"
      title="Configurações"
      action="mudar a cor e o escudo da escola"
      fallbackHref="/inicio"
      fallbackLabel="o início"
    >
      {school ? <SchoolSettingsView school={school} /> : null}
    </RequirePermission>
  );
}
