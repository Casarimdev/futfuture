import { NewAnnouncementView } from '../../../announcements/NewAnnouncementView';
import { useAuth } from '../../../auth/AuthProvider';
import { RequirePermission } from '../../../auth/RequirePermission';

/** Só dono e admin. O treinador, por link direto, vê o aviso no lugar do formulário. */
export default function NewAnnouncementRoute() {
  const { school } = useAuth();
  return (
    <RequirePermission
      permission="writeAnnouncements"
      title="Novo comunicado"
      action="enviar comunicados"
      fallbackHref="/comunicados"
      fallbackLabel="Comunicados"
    >
      {school ? <NewAnnouncementView school={school} /> : null}
    </RequirePermission>
  );
}
