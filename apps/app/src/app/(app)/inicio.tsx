import { useRouter } from 'expo-router';
import { View } from 'react-native';
import { Button, Card, ListRow, Screen, Text } from '../../components';
import { useAuth } from '../../auth/AuthProvider';

/** Atalhos do Modo Essencial, na ordem da tela. Cada tarefa liga o seu à tela dela. */
const SHORTCUTS = ['Turmas', 'Alunos', 'Chamada', 'Financeiro', 'Comunicados'] as const;

export default function HomeScreen() {
  const router = useRouter();
  const { school, signOut } = useAuth();
  return (
    <Screen>
      <Text variant="displayLg" accessibilityRole="header">
        {school?.name ?? 'FUTFuture'}
      </Text>
      <Card>
        {SHORTCUTS.map((label, index) => (
          // Ainda sem tela: sem seta e sem toque; a leitura de tela avisa.
          <View
            key={label}
            accessible
            accessibilityLabel={`${label}, ainda não disponível`}
            accessibilityState={{ disabled: true }}
          >
            <ListRow title={label} detail="Em breve" divider={index < SHORTCUTS.length - 1} />
          </View>
        ))}
      </Card>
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
