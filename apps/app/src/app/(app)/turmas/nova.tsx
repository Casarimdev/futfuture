import { useRouter } from 'expo-router';
import { Screen, TopBar } from '../../../components';
import { useAuth } from '../../../auth/AuthProvider';
import { createClassGroup } from '../../../classGroups/api';
import { backTo } from '../../../lib/backTo';
import { ClassGroupForm } from '../../../classGroups/ClassGroupForm';

export default function NewClassGroupScreen() {
  const router = useRouter();
  const { school } = useAuth();
  return (
    <Screen header={<TopBar title="Nova turma" fallbackHref="/turmas" />}>
      <ClassGroupForm
        submitLabel="Criar turma"
        onSubmit={async (data) => {
          // O grupo (app) só monta com escola; o if é para o TypeScript.
          if (!school) return null;
          const { error } = await createClassGroup(school.id, data);
          if (error) return error;
          backTo(router, '/turmas');
          return null;
        }}
      />
    </Screen>
  );
}
