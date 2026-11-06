import { formatSessionDateLong, greeting, schoolToday } from '@futfuture/shared';
import { useRouter } from 'expo-router';
import { CalendarCheck, Plus } from 'lucide-react-native';
import { StyleSheet, View } from 'react-native';
import { Button, FrameHeader, Screen } from '../../components';
import { MissingStudentsCard } from '../../attendance/MissingStudentsCard';
import { DEFAULT_SCHOOL_TIMEZONE, useAuth } from '../../auth/AuthProvider';
import { useLayoutMode } from '../../frame/useLayoutMode';
import { now } from '../../lib/clock';
import { isDemoMode } from '../../lib/env';

export default function HomeScreen() {
  const router = useRouter();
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
      {/* Sem cartão de atalhos: na web larga o menu lateral faz isso; no celular, a barra inferior. */}
      {school ? (
        <View style={wide && styles.half}>
          <MissingStudentsCard school={school} />
        </View>
      ) : null}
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
  half: { flex: 1 },
});
