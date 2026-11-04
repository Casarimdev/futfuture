import {
  authErrorMessage,
  fieldErrors,
  PASSWORD_MIN_LENGTH,
  signUpSchema,
  type SignUpInput,
} from '@futfuture/shared';
import { useRouter } from 'expo-router';
import { useState } from 'react';
import { Button, Screen, Text, TextField } from '../../components';
import { FormMessage } from '../../auth/FormMessage';
import { supabase } from '../../lib/supabase';

type Errors = Partial<Record<keyof SignUpInput, string>>;

export default function SignUpScreen() {
  const router = useRouter();
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [errors, setErrors] = useState<Errors>({});
  const [formError, setFormError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);

  async function handleSubmit() {
    setFormError(null);
    const parsed = signUpSchema.safeParse({ email, password });
    if (!parsed.success) {
      setErrors(fieldErrors<keyof SignUpInput>(parsed.error));
      return;
    }
    setErrors({});
    setLoading(true);
    const { data, error } = await supabase.auth.signUp(parsed.data);
    setLoading(false);
    if (error) {
      setFormError(authErrorMessage(error));
      return;
    }
    // Sem sessão: a confirmação de e-mail está ligada no Supabase; o dono digita o código.
    if (!data.session) {
      router.push({ pathname: '/confirmar-email', params: { email: parsed.data.email } });
    }
    // Com sessão, o layout leva para o onboarding.
  }

  return (
    <Screen>
      <Text variant="displayLg" color="brand" accessibilityRole="header">
        FUTFuture
      </Text>
      <Text variant="title">Criar conta</Text>
      <Text color="inkMuted">
        {`Use o e-mail que você mais confere. A senha precisa ter pelo menos ${PASSWORD_MIN_LENGTH} caracteres.`}
      </Text>
      <TextField
        label="E-mail"
        value={email}
        onChangeText={setEmail}
        error={errors.email}
        keyboardType="email-address"
        autoCapitalize="none"
        autoComplete="email"
        textContentType="emailAddress"
      />
      <TextField
        label="Senha"
        value={password}
        onChangeText={setPassword}
        error={errors.password}
        secureTextEntry
        autoComplete="new-password"
        textContentType="newPassword"
        onSubmitEditing={handleSubmit}
      />
      <FormMessage message={formError} tone="error" />
      <Button label="Criar conta" onPress={handleSubmit} loading={loading} />
      <Button label="Já tenho conta" variant="secondary" onPress={() => router.back()} />
    </Screen>
  );
}
