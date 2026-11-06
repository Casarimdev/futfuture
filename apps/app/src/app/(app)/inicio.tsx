import { formatSessionDateLong, greeting, schoolToday } from '@futfuture/shared';
import { useRouter, type Href } from 'expo-router';
import { CalendarCheck, Plus } from 'lucide-react-native';
import { StyleSheet, View } from 'react-native';
import { Button, Card, FrameHeader, ListRow, Screen, Text } from '../../components';
import { MissingStudentsCard } from '../../attendance/MissingStudentsCard';
import { DEFAULT_SCHOOL_TIMEZONE, useAuth } from '../../auth/AuthProvider';
import { useLayoutMode } from '../../frame/useLayoutMode';
import { now } from '../../lib/clock';
import { isDemoMode } from '../../lib/env';
import { useTheme } from '../../theme';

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
  const theme = useTheme();
  const wide = useLayoutMode() === 'wide';
  const { school, signOut } = useAuth();
  const timezone = school?.timezone ?? DEFAULT_SCHOOL_TIMEZONE;
  const at = now();
  // O coach não cadastra aluno (o banco recusa); o botão nem aparece para ele.
  const canAddStudents = school?.role !== 'coach';

  const actions = (
    <>
      {canAddStudents ? (
        <Button
          label="Novo aluno"
          Icon={Plus}
          variant="ghostOnFrame"
          onPress={() => router.push('/alunos/novo')}
        />
      ) : null}
      <Button
        label="Fazer chamada"
        Icon={CalendarCheck}
        variant="primaryOnFrame"
        onPress={() => router.navigate('/chamada')}
      />
    </>
  );

  const shortcuts = (
    <Card style={wide && styles.half}>
      <Text variant="heading" accessibilityRole="header">
        Atalhos
      </Text>
      <View>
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
      </View>
    </Card>
  );

  return (
    <Screen
      width="page"
      overlap
      top={
        <FrameHeader
          back={false}
          search
          overlap
          eyebrow={formatSessionDateLong(schoolToday(timezone, at))}
          title={greeting(timezone, at)}
          subtitle={school?.name ?? 'FUTFuture'}
          actions={actions}
        />
      }
    >
      <View style={[wide && styles.row, { gap: theme.space[6] }]}>
        {/* Lugar provisório dos sumidos: o definitivo é o painel do início (tarefa 20). */}
        {school ? (
          <View style={wide && styles.half}>
            <MissingStudentsCard school={school} />
          </View>
        ) : null}
        {shortcuts}
      </View>
      {/* Na web larga, sair fica no cartão da escola, no rodapé do menu. */}
      {wide ? null : <Button label="Sair" variant="secondary" onPress={signOut} />}
      {/* Só para quem desenvolve: na demonstração aos donos, fica de fora (o endereço continua). */}
      {__DEV__ && !isDemoMode() ? (
        <Button
          label="Catálogo de componentes"
          variant="secondary"
          onPress={() => router.push('/dev/componentes')}
        />
      ) : null}
    </Screen>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: 'row', alignItems: 'flex-start' },
  half: { flex: 1 },
});
