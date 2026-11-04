import { useState } from 'react';
import { Button, Screen, Text } from '../components';
import { useAuth } from './AuthProvider';

/**
 * Quando não deu para conferir se o usuário tem escola. Nunca manda para o onboarding:
 * um dono com escola, sem internet, poderia criar uma segunda.
 */
export function SchoolCheckError() {
  const { retrySchoolCheck, signOut } = useAuth();
  const [retrying, setRetrying] = useState(false);

  async function handleRetry() {
    setRetrying(true);
    await retrySchoolCheck();
    setRetrying(false);
  }

  return (
    <Screen>
      <Text variant="displayLg" color="brand" accessibilityRole="header">
        FUTFuture
      </Text>
      <Text variant="title" accessibilityRole="alert">
        Sem conexão. Tente de novo
      </Text>
      <Text color="inkMuted">
        Não conseguimos abrir os dados da sua escola. Confira sua internet e toque em &quot;Tentar
        de novo&quot;.
      </Text>
      <Button label="Tentar de novo" onPress={handleRetry} loading={retrying} />
      <Button label="Sair" variant="secondary" onPress={signOut} />
    </Screen>
  );
}
