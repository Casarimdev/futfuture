import { RequirePermission } from '../../auth/RequirePermission';
import { useAuth } from '../../auth/AuthProvider';
import { TeamView } from '../../team/TeamView';

/** Equipe: só o owner. Admin e coach (pelo menu não chegam) veem o aviso. */
export default function TeamRoute() {
  const { school } = useAuth();
  return (
    <RequirePermission
      permission="manageTeam"
      title="Equipe"
      action="ver e mudar a equipe"
      fallbackHref="/inicio"
      fallbackLabel="o início"
    >
      {/* O grupo (app) só monta com escola; o if é para o TypeScript. */}
      {school ? <TeamView school={school} /> : null}
    </RequirePermission>
  );
}
