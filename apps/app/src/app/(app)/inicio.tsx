import { useRouter, type Href } from 'expo-router';
import { View } from 'react-native';
import { Button, Card, ListRow, Screen, Text } from '../../components';
import { MissingStudentsCard } from '../../attendance/MissingStudentsCard';
import { useAuth } from '../../auth/AuthProvider';

/**
 * Atalhos do Modo Essencial, na ordem da tela. Cada tarefa liga o seu à tela dela
 * (`href`); sem `href`, o atalho aparece como "Em breve".
 */
const SHORTCUTS: readonly { label: string; href?: Href }[] = [
  { label: 'Turmas', href: '/turmas' },
  { label: 'Alunos', href: '/alunos' },
  { label: 'Chamada', href: '/chamada' },
  { label: 'Financeiro' },
  { label: 'Comunicados' },
];

export default function HomeScreen() {
  const router = useRouter();
  const { school, signOut } = useAuth();
  return (
    <Screen>
      <Text variant="displayLg" accessibilityRole="header">
        {school?.name ?? 'FUTFuture'}
      </Text>
      {/* Lugar provisório: o definitivo é o painel do início (tarefa 20). */}
      {school ? <MissingStudentsCard school={school} /> : null}
      <Card>
        {SHORTCUTS.map(({ label, href }, index) => {
          const divider = index < SHORTCUTS.length - 1;
          if (href) {
            return (
              <ListRow
                key={label}
                title={label}
                divider={divider}
                onPress={() => router.push(href)}
              />
            );
          }
          return (
            // Ainda sem tela: sem seta e sem toque; a leitura de tela avisa.
            <View
              key={label}
              accessible
              accessibilityLabel={`${label}, ainda não disponível`}
              accessibilityState={{ disabled: true }}
            >
              <ListRow title={label} detail="Em breve" divider={divider} />
            </View>
          );
        })}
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
