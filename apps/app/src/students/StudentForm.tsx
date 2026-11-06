import {
  fieldErrors,
  formatCpfInput,
  formatDateInput,
  formatPhoneInput,
  joinPtBr,
  studentEditSchema,
  studentSchema,
  toBrazilE164,
  toDateInput,
  type StudentData,
  type StudentEditData,
  type StudentInput,
} from '@futfuture/shared';
import type { ZodError } from 'zod';
import { ChevronDown, ChevronUp } from 'lucide-react-native';
import { useEffect, useRef, useState, type ComponentRef, type ReactNode } from 'react';
import { Pressable, StyleSheet, TextInput, View } from 'react-native';
import { Button, ChoiceList, ListRow, Text, TextField, type ChoiceOption } from '../components';
import { FormMessage } from '../auth/FormMessage';
import { focusRing, useFocusVisible, useTheme } from '../theme';
import { findGuardianByPhone, type GuardianMatch, type StudentDetail } from './api';

type Errors = Partial<Record<keyof StudentInput, string>>;

type StudentFormProps = {
  /** Texto do botão principal ("Cadastrar aluno", "Salvar aluno"). */
  submitLabel: string;
  /** Ações secundárias abaixo do botão principal. */
  children?: ReactNode;
} & (
  | {
      mode: 'create';
      schoolId: string;
      /** Turmas ativas, já em ordem alfabética. */
      classGroupOptions: readonly ChoiceOption[];
      /** Turma que já vem marcada (a única da escola, ou a turma de onde o cadastro foi aberto). */
      initialClassGroupId: string | null;
      /** Grava. Devolve a frase de erro para mostrar, ou `null` se deu certo. */
      onSubmit: (data: StudentData) => Promise<string | null>;
    }
  | {
      mode: 'edit';
      /** Aluno com o responsável (o formulário de edição só aparece quando dá para vê-lo). */
      initial: StudentDetail & { guardian: NonNullable<StudentDetail['guardian']> };
      onSubmit: (data: StudentEditData) => Promise<string | null>;
    }
);

/**
 * Cadastro e edição do aluno. Só nome, turma e nome e telefone do responsável são obrigatórios;
 * o resto fica em "Mais dados (opcional)". No cadastro, um telefone que já é de um responsável
 * da escola liga o aluno novo a ele (irmãos).
 */
export function StudentForm(props: StudentFormProps) {
  const theme = useTheme();
  const initial = props.mode === 'edit' ? props.initial : null;
  const guardian = initial?.guardian ?? null;

  const [name, setName] = useState(initial?.name ?? '');
  const [classGroupId, setClassGroupId] = useState<string | null>(
    props.mode === 'create' ? props.initialClassGroupId : null,
  );
  const [guardianPhone, setGuardianPhone] = useState(
    guardian ? formatPhoneInput(guardian.phone) : '',
  );
  const [guardianName, setGuardianName] = useState(guardian?.name ?? '');
  const [birthDate, setBirthDate] = useState(
    initial?.birth_date ? toDateInput(initial.birth_date) : '',
  );
  const [document, setDocument] = useState(
    initial?.document ? formatCpfInput(initial.document) : '',
  );
  const [guardianEmail, setGuardianEmail] = useState(guardian?.email ?? '');
  const [guardianDocument, setGuardianDocument] = useState(
    guardian?.document ? formatCpfInput(guardian.document) : '',
  );
  const [moreOpen, setMoreOpen] = useState(
    Boolean(initial?.birth_date || initial?.document || guardian?.email || guardian?.document),
  );
  const [errors, setErrors] = useState<Errors>({});
  const [formError, setFormError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  // Resultado da busca, com o telefone procurado: se o campo mudou, o aviso some na hora.
  const [lookup, setLookup] = useState<{ phone: string; match: GuardianMatch | null } | null>(null);
  const phoneRef = useRef<ComponentRef<typeof TextInput>>(null);

  // Cadastro: com o telefone completo, procura um responsável da escola com ele.
  const schoolId = props.mode === 'create' ? props.schoolId : null;
  const e164 = toBrazilE164(guardianPhone);
  useEffect(() => {
    if (!schoolId || !e164) return;
    let current = true;
    void findGuardianByPhone(schoolId, e164).then(({ data }) => {
      // Se a busca falhar, segue sem o aviso: o banco reaproveita o responsável do mesmo jeito.
      if (current) setLookup({ phone: e164, match: data ?? null });
    });
    return () => {
      current = false;
    };
  }, [schoolId, e164]);
  const match = lookup && lookup.phone === e164 ? lookup.match : null;

  async function handleSubmit() {
    if (loading) return;
    setFormError(null);
    const values = {
      name,
      birthDate,
      document,
      // Responsável já cadastrado: o banco mantém os dados dele; o nome só passa na validação.
      guardianName: match ? match.name : guardianName,
      guardianPhone,
      guardianEmail,
      guardianDocument,
    };
    let submit: () => Promise<string | null>;
    if (props.mode === 'create') {
      const parsed = studentSchema.safeParse({ ...values, classGroupId: classGroupId ?? '' });
      if (!parsed.success) return showErrors(parsed.error);
      submit = () => props.onSubmit(parsed.data);
    } else {
      const parsed = studentEditSchema.safeParse(values);
      if (!parsed.success) return showErrors(parsed.error);
      submit = () => props.onSubmit(parsed.data);
    }
    setErrors({});
    setLoading(true);
    try {
      setFormError(await submit());
    } finally {
      setLoading(false);
    }
  }

  function showErrors(error: ZodError) {
    const next = fieldErrors<keyof StudentInput>(error);
    setErrors(next);
    // Erro num campo de "Mais dados": abre a seção para a pessoa ver.
    if (next.birthDate || next.document || next.guardianEmail || next.guardianDocument) {
      setMoreOpen(true);
    }
  }

  const siblings = guardian?.siblings.map((sibling) => sibling.name) ?? [];
  const Chevron = moreOpen ? ChevronUp : ChevronDown;

  return (
    <>
      <TextField
        label="Nome do aluno"
        value={name}
        onChangeText={setName}
        error={errors.name}
        autoCapitalize="words"
      />
      {props.mode === 'create' ? (
        <ChoiceList
          label="Turma"
          options={props.classGroupOptions}
          value={classGroupId}
          onChange={setClassGroupId}
          error={errors.classGroupId}
        />
      ) : null}

      <Text variant="heading" accessibilityRole="header">
        Responsável
      </Text>
      <TextField
        ref={phoneRef}
        label="Telefone ou WhatsApp do responsável"
        value={guardianPhone}
        onChangeText={(next) => setGuardianPhone(formatPhoneInput(next, guardianPhone))}
        error={errors.guardianPhone}
        hint="Com DDD, ex.: (12) 99123-4567"
        keyboardType="phone-pad"
      />
      {match ? (
        <View style={{ gap: theme.space[1] }}>
          <Text accessibilityLiveRegion="polite">
            {match.studentNames.length > 0
              ? `Esse telefone já é de ${match.name}, responsável por ${joinPtBr(match.studentNames)}.`
              : `Esse telefone já é de ${match.name}.`}{' '}
            O aluno novo fica ligado a esse responsável.
          </Text>
          <CheckPhoneLink onPress={() => phoneRef.current?.focus()} />
        </View>
      ) : (
        <TextField
          label="Nome do responsável"
          value={guardianName}
          onChangeText={setGuardianName}
          error={errors.guardianName}
          autoCapitalize="words"
        />
      )}
      {siblings.length > 0 ? (
        <Text color="inkMuted">
          Os dados do responsável valem também para {joinPtBr(siblings)}.
        </Text>
      ) : null}

      <ListRow
        title="Mais dados (opcional)"
        divider={false}
        onPress={() => setMoreOpen((current) => !current)}
        accessibilityState={{ expanded: moreOpen }}
        right={
          <Chevron
            color={theme.colors.inkMuted}
            size={theme.size.icon}
            strokeWidth={theme.line.icon}
          />
        }
      />
      {moreOpen ? (
        <>
          <TextField
            label="Data de nascimento (opcional)"
            value={birthDate}
            onChangeText={(next) => setBirthDate(formatDateInput(next))}
            error={errors.birthDate}
            hint="Ex.: 10/05/2016"
            keyboardType="number-pad"
          />
          <TextField
            label="CPF do aluno (opcional)"
            value={document}
            onChangeText={(next) => setDocument(formatCpfInput(next))}
            error={errors.document}
            keyboardType="number-pad"
          />
          <TextField
            label="E-mail do responsável (opcional)"
            value={guardianEmail}
            onChangeText={setGuardianEmail}
            error={errors.guardianEmail}
            keyboardType="email-address"
            autoCapitalize="none"
            autoComplete="email"
            editable={!match}
          />
          <TextField
            label="CPF do responsável (opcional)"
            value={guardianDocument}
            onChangeText={(next) => setGuardianDocument(formatCpfInput(next))}
            error={errors.guardianDocument}
            keyboardType="number-pad"
            editable={!match}
          />
        </>
      ) : null}

      <FormMessage message={formError} tone="error" />
      <Button label={props.submitLabel} onPress={handleSubmit} loading={loading} />
      {props.children}
    </>
  );
}

/** Link "Não é esse responsável? Confira o telefone": leva o foco de volta ao telefone. */
function CheckPhoneLink({ onPress }: { onPress: () => void }) {
  const theme = useTheme();
  const { focusVisible: focused, onFocus, onBlur } = useFocusVisible();
  return (
    <Pressable
      accessibilityRole="link"
      accessibilityLabel="Não é esse responsável? Confira o telefone"
      onPress={onPress}
      onFocus={onFocus}
      onBlur={onBlur}
      style={[
        styles.link,
        { minHeight: theme.size.touch, borderRadius: theme.radius.sm },
        focusRing(theme, focused),
      ]}
    >
      <Text variant="label" color="brand" style={styles.underline}>
        Não é esse responsável? Confira o telefone
      </Text>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  link: { justifyContent: 'center', alignSelf: 'flex-start' },
  underline: { textDecorationLine: 'underline' },
});
