import { useRouter } from 'expo-router';
import { Button, Screen, Text } from '../../components';
import { useAuth } from '../../auth/AuthProvider';

export default function HomeScreen() {
  const router = useRouter();
  const { session, signOut } = useAuth();
  return (
    <Screen>
      <Text variant="displayLg" color="brand" accessibilityRole="header">
        FUTFuture
      </Text>
      {session?.user.email ? (
        <Text color="inkMuted">{`Você entrou como ${session.user.email}`}</Text>
      ) : null}
      <Button label="Sair" variant="secondary" onPress={signOut} />
      {__DEV__ ? (
        <Button
          label="Catálogo de componentes"
          variant="secondary"
          onPress={() => router.push('/dev/componentes')}
        />
      ) : null}
    </Screen>
  );
}
