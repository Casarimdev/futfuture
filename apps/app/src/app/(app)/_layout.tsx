import { Stack } from 'expo-router';
import { AttendanceQueueProvider } from '../../attendance/AttendanceQueueProvider';

export default function SignedInLayout() {
  return (
    // A fila da chamada vive enquanto a pessoa está logada, em qualquer tela.
    <AttendanceQueueProvider>
      <Stack screenOptions={{ headerShown: false }} />
    </AttendanceQueueProvider>
  );
}
