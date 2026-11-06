import { useRouter } from 'expo-router';
import { CircleCheck, Circle } from 'lucide-react-native';
import { StyleSheet, View } from 'react-native';
import { Button, Card, ProgressBar, Text, TextLink } from '../components';
import { useTheme } from '../theme';

export interface FirstSteps {
  hasClassGroup: boolean;
  hasStudent: boolean;
  hasAttendance: boolean;
}

/** Quantos dos três passos já foram feitos. */
export function firstStepsDone(steps: FirstSteps): number {
  return [steps.hasClassGroup, steps.hasStudent, steps.hasAttendance].filter(Boolean).length;
}

/**
 * "Primeiros passos" do início vazio: criar a primeira turma, cadastrar os alunos e fazer a
 * primeira chamada, com a barra de progresso. Some quando os três estão feitos (quem chama não
 * mostra). Cada passo feito tem o ícone e a palavra "Feito", nunca só a cor.
 */
export function FirstStepsCard({ steps }: { steps: FirstSteps }) {
  const theme = useTheme();
  const router = useRouter();
  const done = firstStepsDone(steps);

  const items = [
    {
      key: 'turma',
      title: 'Criar a primeira turma',
      detail: 'Com os dias e o horário dos treinos.',
      done: steps.hasClassGroup,
      action: (
        <Button
          label="Criar turma"
          variant="secondary"
          onPress={() => router.push('/turmas/nova')}
        />
      ),
    },
    {
      key: 'alunos',
      title: 'Cadastrar os alunos',
      detail: 'Traga a planilha que você já usa, ou cadastre um por um.',
      done: steps.hasStudent,
      action: (
        <View style={[styles.row, styles.wrap, { gap: theme.space[3] }]}>
          <Button
            label="Importar planilha"
            variant="secondary"
            onPress={() => router.push('/alunos/importar')}
          />
          <TextLink label="Adicionar um por um" onPress={() => router.push('/alunos/novo')} />
        </View>
      ),
    },
    {
      key: 'chamada',
      title: 'Fazer a primeira chamada',
      detail: 'Um toque por aluno: todos começam presentes.',
      done: steps.hasAttendance,
      action: (
        <Button
          label="Fazer a primeira chamada"
          variant="secondary"
          onPress={() => router.navigate('/chamada')}
        />
      ),
    },
  ];

  return (
    <Card testID="first-steps">
      <Text variant="heading" accessibilityRole="header">
        Primeiros passos
      </Text>
      <View
        accessible
        accessibilityLabel={`${done} de 3 passos feitos`}
        style={{ gap: theme.space[1] }}
      >
        <ProgressBar value={done / 3} />
        <Text variant="caption" color="inkMuted">
          {done} de 3 feitos
        </Text>
      </View>
      {items.map((item, index) => {
        const Icon = item.done ? CircleCheck : Circle;
        return (
          <View
            key={item.key}
            testID={`first-step-${item.key}`}
            style={[
              styles.row,
              { gap: theme.space[3], paddingVertical: theme.space[2], alignItems: 'flex-start' },
              index < items.length - 1 && {
                borderBottomWidth: theme.line.border,
                borderBottomColor: theme.colors.border,
              },
            ]}
          >
            <Icon
              color={item.done ? theme.colors.brand : theme.colors.inkMuted}
              size={theme.size.icon}
              strokeWidth={theme.line.icon}
            />
            <View style={[styles.fill, { gap: theme.space[2] }]}>
              <View>
                <Text variant="bodyStrong">{item.title}</Text>
                <Text variant="caption" color="inkMuted">
                  {item.done ? 'Feito' : item.detail}
                </Text>
              </View>
              {item.done ? null : item.action}
            </View>
          </View>
        );
      })}
    </Card>
  );
}

const styles = StyleSheet.create({
  fill: { flex: 1 },
  row: { flexDirection: 'row', alignItems: 'center' },
  wrap: { flexWrap: 'wrap' },
});
