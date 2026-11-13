import {
  fieldErrors,
  memberNameSchema,
  type MemberNameData,
  type MemberNameInput,
} from '@futfuture/shared';
import { useCallback, useState } from 'react';
import { TextField } from '../components';
import type { NameResult } from './api';

type NameErrors = Partial<Record<keyof MemberNameInput, string>>;

/**
 * Estado do formulário de nome e apelido ("Meus dados" e a janela "Editar nome" da Equipe).
 * Confere com as regras de shared antes de gravar; se o banco recusar o nome, o erro vai no campo.
 */
export function useMemberNameForm(
  save: (names: MemberNameData) => Promise<NameResult>,
  /** A pessoa mexeu num campo (ex.: para apagar o "Salvo."). */
  onEdit?: () => void,
) {
  const [fullName, setFullName] = useState('');
  const [nickname, setNickname] = useState('');
  const [errors, setErrors] = useState<NameErrors>({});
  const [formError, setFormError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  const reset = useCallback((values: { fullName: string | null; nickname: string | null }) => {
    setFullName(values.fullName ?? '');
    setNickname(values.nickname ?? '');
    setErrors({});
    setFormError(null);
  }, []);

  /** Grava; devolve os valores gravados, ou `null` se algo não passou. */
  async function submit(): Promise<MemberNameData | null> {
    if (saving) return null;
    setFormError(null);
    const parsed = memberNameSchema.safeParse({ fullName, nickname });
    if (!parsed.success) {
      setErrors(fieldErrors<keyof MemberNameInput>(parsed.error));
      return null;
    }
    setErrors({});
    setSaving(true);
    const result = await save(parsed.data);
    setSaving(false);
    if (result.error !== null) {
      if (result.field) setErrors({ [result.field]: result.error });
      else setFormError(result.error);
      return null;
    }
    // Mostra o que ficou gravado (sem os espaços a mais).
    setFullName(result.data.fullName);
    setNickname(result.data.nickname ?? '');
    return result.data;
  }

  return {
    fullName,
    nickname,
    setFullName: (value: string) => {
      onEdit?.();
      setFullName(value);
    },
    setNickname: (value: string) => {
      onEdit?.();
      setNickname(value);
    },
    errors,
    formError,
    saving,
    reset,
    submit,
  };
}

interface MemberNameFieldsProps {
  form: ReturnType<typeof useMemberNameForm>;
  /** "Seu nome" na própria linha; "nome da pessoa" quando o dono edita outra. */
  self: boolean;
  onSubmitEditing?: () => void;
}

export function MemberNameFields({ form, self, onSubmitEditing }: MemberNameFieldsProps) {
  return (
    <>
      <TextField
        label="Nome completo"
        value={form.fullName}
        onChangeText={form.setFullName}
        error={form.errors.fullName}
        hint="Nome e sobrenome."
        autoCapitalize="words"
        autoCorrect={false}
        spellCheck={false}
        autoComplete={self ? 'name' : 'off'}
        textContentType={self ? 'name' : 'none'}
      />
      <TextField
        label="Apelido (opcional)"
        value={form.nickname}
        onChangeText={form.setNickname}
        error={form.errors.nickname}
        hint={
          self
            ? 'Como você aparece para a equipe. Ex.: Prof. Léo'
            : 'Como a pessoa aparece para a equipe. Ex.: Prof. Léo'
        }
        autoCapitalize="words"
        autoCorrect={false}
        spellCheck={false}
        autoComplete="off"
        textContentType={self ? 'nickname' : 'none'}
        onSubmitEditing={onSubmitEditing}
      />
    </>
  );
}
