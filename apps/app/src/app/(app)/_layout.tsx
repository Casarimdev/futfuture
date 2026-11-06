import { Stack } from 'expo-router';
import { AttendanceQueueProvider } from '../../attendance/AttendanceQueueProvider';
import { useAuth } from '../../auth/AuthProvider';
import { AppFrame } from '../../frame/AppFrame';
import { StudentCountProvider } from '../../frame/StudentCountProvider';
import { SearchProvider } from '../../search/SearchProvider';

export default function SignedInLayout() {
  const { initializing, school } = useAuth();
  // Abrindo o app, a URL resolve aqui (ver src/app/_layout.tsx), mas nenhuma tela monta antes de
  // saber quem está logado.
  if (initializing) return null;
  return (
    // A fila da chamada vive enquanto a pessoa está logada, em qualquer tela.
    <AttendanceQueueProvider>
      <StudentCountProvider schoolId={school?.id ?? null}>
        {/* O menu lateral (ou a barra inferior) fica parado; só as telas trocam. */}
        {/* A busca geral (e o Ctrl K) vale em todas as telas da escola. */}
        <SearchProvider>
          <AppFrame>
            <Stack screenOptions={{ headerShown: false }} />
          </AppFrame>
        </SearchProvider>
      </StudentCountProvider>
    </AttendanceQueueProvider>
  );
}
