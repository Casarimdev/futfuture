import { authErrorMessage, fieldErrors, signInSchema, type SignInInput } from '@futfuture/shared';
import { useRouter } from 'expo-router';
import { useState } from 'react';
import { Button, Screen, Text, TextField } from '../../components';
import { FormMessage } from '../../auth/FormMessage';
import { supabase } from '../../lib/supabase';

type Errors = Partial<Record<keyof SignInInput, string>>;

export default function SignInScreen() {
  const router = useRouter();
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [errors, setErrors] = useState<Errors>({});
  const [formError, setFormError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);

  async function handleSubmit() {
    setFormError(null);
    const parsed = signInSchema.safeParse({ email, password });
    if (!parsed.success) {
      setErrors(fieldErrors<keyof SignInInput>(parsed.error));
      return;
    }
    setErrors({});
    setLoading(true);
    const { error } = await supabase.auth.signInWithPassword(parsed.data);
    setLoading(false);
    if (error) {
      // Conta criada com a confirmação ligada e ainda não confirmada: manda um código e pede.
      if (error.code === 'email_not_confirmed') {
        await supabase.auth.resend({ type: 'signup', email: parsed.data.email });
        router.push({ pathname: '/confirmar-email', params: { email: parsed.data.email } });
        return;
      }
      setFormError(authErrorMessage(error));
    }
    // Com sucesso, o layout leva para o início (ou para o onboarding, sem escola).
  }

  return (
    <Screen>
      <Text variant="displayLg" color="brand" accessibilityRole="header">
        FUTFuture
      </Text>
      <Text variant="title">Entrar</Text>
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
        autoComplete="current-password"
        textContentType="password"
        onSubmitEditing={handleSubmit}
      />
      <FormMessage message={formError} tone="error" />
      <Button label="Entrar" onPress={handleSubmit} loading={loading} />
      <Button label="Criar conta" variant="secondary" onPress={() => router.push('/criar-conta')} />
      <Button
        label="Esqueci a senha"
        variant="secondary"
        onPress={() => router.push({ pathname: '/esqueci-a-senha', params: { email } })}
      />
    </Screen>
  );
}
