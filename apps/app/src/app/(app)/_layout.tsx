import { Stack } from 'expo-router';
import { AttendanceQueueProvider } from '../../attendance/AttendanceQueueProvider';
import { useAuth } from '../../auth/AuthProvider';
import { AppFrame } from '../../frame/AppFrame';
import { StudentCountProvider } from '../../frame/StudentCountProvider';

export default function SignedInLayout() {
  const { school } = useAuth();
  return (
    // A fila da chamada vive enquanto a pessoa está logada, em qualquer tela.
    <AttendanceQueueProvider>
      <StudentCountProvider schoolId={school?.id ?? null}>
        {/* O menu lateral (ou a barra inferior) fica parado; só as telas trocam. */}
        <AppFrame>
          <Stack screenOptions={{ headerShown: false }} />
        </AppFrame>
      </StudentCountProvider>
    </AttendanceQueueProvider>
  );
}
