import {
  createSchoolErrorMessage,
  createSchoolSchema,
  fieldErrors,
  formatPhoneInput,
  formatStateInput,
  isAlreadyOwnerError,
  MEMBER_NAME_FIELD_HINTS,
  NETWORK_ERROR_MESSAGE,
  teamErrorMessage,
  type CreateSchoolInput,
} from '@futfuture/shared';
import { useState } from 'react';
import { Button, Text, TextField } from '../components';
import { AuthFrame } from '../frame/AuthFrame';
import { toSchoolSummary, useAuth } from '../auth/AuthProvider';
import { FormMessage } from '../auth/FormMessage';
import { supabase } from '../lib/supabase';

type Errors = Partial<Record<keyof CreateSchoolInput, string>>;

/** Onboarding, passo 1: a escola com o mínimo. O layout leva ao início quando ela existe. */
export default function OnboardingScreen() {
  const { checkSchoolNow, setSchoolCreated, signOut } = useAuth();
  const [ownerFullName, setOwnerFullName] = useState('');
  const [name, setName] = useState('');
  const [phone, setPhone] = useState('');
  const [city, setCity] = useState('');
  const [state, setState] = useState('');
  const [errors, setErrors] = useState<Errors>({});
  const [formError, setFormError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);

  async function createSchool() {
    const parsed = createSchoolSchema.safeParse({ ownerFullName, name, phone, city, state });
    if (!parsed.success) {
      setErrors(fieldErrors<keyof CreateSchoolInput>(parsed.error));
      return;
    }
    setErrors({});

    // Confere de novo antes de criar: a escola pode já existir (outro aparelho, ou uma
    // tentativa anterior que deu certo mas cuja resposta se perdeu na rede).
    try {
      if (await checkSchoolNow()) return;
    } catch {
      setFormError(NETWORK_ERROR_MESSAGE);
      return;
    }

    const { data, error, status } = await supabase.rpc('create_school', {
      p_name: parsed.data.name,
      p_phone: parsed.data.phone,
      p_full_name: parsed.data.ownerFullName,
      p_city: parsed.data.city,
      p_state: parsed.data.state,
    });
    if (error) {
      if (isAlreadyOwnerError(error)) {
        // O banco já tem a escola deste dono: vai para ela.
        await checkSchoolNow().catch(() => setFormError(NETWORK_ERROR_MESSAGE));
        return;
      }
      // O banco confere o nome com as mesmas regras do formulário; se recusar, o erro vai no campo.
      if (error.hint && error.hint in MEMBER_NAME_FIELD_HINTS) {
        setErrors({ ownerFullName: teamErrorMessage(error) });
        return;
      }
      setFormError(createSchoolErrorMessage(error, status));
      return;
    }
    setSchoolCreated(
      toSchoolSummary(
        data as { id: string; name: string; timezone?: string; city?: string | null },
      ),
    );
  }

  async function handleSubmit() {
    if (loading) return;
    setFormError(null);
    setLoading(true);
    try {
      await createSchool();
    } finally {
      setLoading(false);
    }
  }

  return (
    <AuthFrame>
      <Text variant="title" accessibilityRole="header">
        Vamos criar sua escola
      </Text>
      <Text color="inkMuted">Só o essencial agora. O resto você completa depois.</Text>
      <TextField
        label="Seu nome completo"
        value={ownerFullName}
        onChangeText={setOwnerFullName}
        error={errors.ownerFullName}
        hint="Nome e sobrenome. É como a equipe vai ver você."
        autoCapitalize="words"
        autoCorrect={false}
        spellCheck={false}
        autoComplete="name"
        textContentType="name"
      />
      <TextField
        label="Nome da escola"
        value={name}
        onChangeText={setName}
        error={errors.name}
        autoCapitalize="words"
        autoComplete="organization"
        textContentType="organizationName"
      />
      <TextField
        label="Telefone ou WhatsApp"
        value={phone}
        // Máscara enquanto digita; aceita colar com +55 (sem maxLength, que cortaria o colado).
        onChangeText={(next) => setPhone((previous) => formatPhoneInput(next, previous))}
        error={errors.phone}
        hint="Com DDD, ex.: (12) 99123-4567."
        keyboardType="phone-pad"
        autoComplete="tel"
        textContentType="telephoneNumber"
      />
      <TextField
        label="Cidade (opcional)"
        value={city}
        onChangeText={setCity}
        error={errors.city}
        autoCapitalize="words"
        textContentType="addressCity"
      />
      <TextField
        label="Estado (opcional)"
        value={state}
        // autoCapitalize não vale na web nem ao colar: a função garante as 2 letras maiúsculas.
        onChangeText={(next) => setState(formatStateInput(next))}
        error={errors.state}
        hint="Sigla, ex.: SP"
        autoCapitalize="characters"
        autoCorrect={false}
        textContentType="addressState"
        onSubmitEditing={handleSubmit}
      />
      <FormMessage message={formError} tone="error" />
      <Button label="Criar escola" onPress={handleSubmit} loading={loading} />
      <Button label="Sair" variant="secondary" onPress={signOut} />
    </AuthFrame>
  );
}
