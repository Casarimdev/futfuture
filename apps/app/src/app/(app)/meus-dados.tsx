import { useAuth } from '../../auth/AuthProvider';
import { MyDataView } from '../../team/MyDataView';

/** Meus dados: nome e apelido de quem está usando. Todos os papéis. */
export default function MyDataRoute() {
  const { school, session } = useAuth();
  // O grupo (app) só monta com escola e sessão; o if é para o TypeScript.
  if (!school || !session) return null;
  return (
    <MyDataView schoolId={school.id} userId={session.user.id} email={session.user.email ?? null} />
  );
}
