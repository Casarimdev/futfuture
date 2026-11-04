import {
  classGroupSchema,
  fieldErrors,
  formatTimeInput,
  toTimeInput,
  type ClassGroupData,
  type ClassGroupInput,
} from '@futfuture/shared';
import { useState, type ReactNode } from 'react';
import { StyleSheet, View } from 'react-native';
import { Button, DayPicker, TextField } from '../components';
import { FormMessage } from '../auth/FormMessage';
import { useTheme } from '../theme';
import type { ClassGroup } from './api';

type Errors = Partial<Record<keyof ClassGroupInput, string>>;

interface ClassGroupFormProps {
  /** Turma para editar; sem ela, o formulário começa vazio. */
  initial?: ClassGroup;
  /** Texto do botão principal ("Criar turma", "Salvar turma"). */
  submitLabel: string;
  /** Grava a turma. Devolve a frase de erro para mostrar, ou `null` se deu certo. */
  onSubmit: (data: ClassGroupData) => Promise<string | null>;
  /** Ações secundárias abaixo do botão principal (ex.: arquivar). */
  children?: ReactNode;
}

/** Nome, dias e horário bastam; categoria e limite de alunos são opcionais. */
export function ClassGroupForm({ initial, submitLabel, onSubmit, children }: ClassGroupFormProps) {
  const theme = useTheme();
  const [name, setName] = useState(initial?.name ?? '');
  const [weekdays, setWeekdays] = useState<number[]>(initial?.weekdays ?? []);
  const [startTime, setStartTime] = useState(initial ? toTimeInput(initial.start_time) : '');
  const [endTime, setEndTime] = useState(initial ? toTimeInput(initial.end_time) : '');
  const [category, setCategory] = useState(initial?.category ?? '');
  const [capacity, setCapacity] = useState(initial?.capacity?.toString() ?? '');
  const [errors, setErrors] = useState<Errors>({});
  const [formError, setFormError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);

  async function handleSubmit() {
    if (loading) return;
    setFormError(null);
    const parsed = classGroupSchema.safeParse({
      name,
      weekdays,
      startTime,
      endTime,
      category,
      capacity,
    });
    if (!parsed.success) {
      setErrors(fieldErrors<keyof ClassGroupInput>(parsed.error));
      return;
    }
    setErrors({});
    setLoading(true);
    try {
      setFormError(await onSubmit(parsed.data));
    } finally {
      setLoading(false);
    }
  }

  return (
    <>
      <TextField
        label="Nome da turma"
        value={name}
        onChangeText={setName}
        error={errors.name}
        hint="Ex.: Sub-9 manhã"
        autoCapitalize="sentences"
      />
      <DayPicker
        label="Dias de treino"
        value={weekdays}
        onChange={setWeekdays}
        error={errors.weekdays}
      />
      <View style={[styles.row, { gap: theme.space[3] }]}>
        <View style={styles.cell}>
          <TextField
            label="Começa"
            value={startTime}
            onChangeText={(next) => setStartTime(formatTimeInput(next))}
            error={errors.startTime}
            hint="Ex.: 18:00"
            keyboardType="number-pad"
          />
        </View>
        <View style={styles.cell}>
          <TextField
            label="Termina"
            value={endTime}
            onChangeText={(next) => setEndTime(formatTimeInput(next))}
            error={errors.endTime}
            hint="Ex.: 19:00"
            keyboardType="number-pad"
          />
        </View>
      </View>
      <TextField
        label="Categoria (opcional)"
        value={category}
        onChangeText={setCategory}
        error={errors.category}
        hint="Ex.: Sub-9, Sub-11"
      />
      <TextField
        label="Limite de alunos (opcional)"
        value={capacity}
        onChangeText={setCapacity}
        error={errors.capacity}
        keyboardType="number-pad"
        onSubmitEditing={handleSubmit}
      />
      <FormMessage message={formError} tone="error" />
      <Button label={submitLabel} onPress={handleSubmit} loading={loading} />
      {children}
    </>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: 'row', alignItems: 'flex-start' },
  cell: { flex: 1 },
});
