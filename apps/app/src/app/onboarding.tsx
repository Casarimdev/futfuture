import { Button, Screen, Text } from '../components';
import { useAuth } from '../auth/AuthProvider';

// Provisória: a tarefa 5 troca esta tela pelo cadastro da escola.
export default function OnboardingScreen() {
  const { signOut } = useAuth();
  return (
    <Screen>
      <Text variant="displayLg" color="brand" accessibilityRole="header">
        FUTFuture
      </Text>
      <Text variant="title">Vamos criar sua escola</Text>
      <Text>
        Sua conta está pronta. O próximo passo é cadastrar a escola, e ele chega em breve.
      </Text>
      <Button label="Sair" variant="secondary" onPress={signOut} />
    </Screen>
  );
}
