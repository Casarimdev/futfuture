import {
  authErrorMessage,
  fieldErrors,
  OTP_CODE_LENGTH,
  verifyEmailSchema,
  type VerifyEmailInput,
} from '@futfuture/shared';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { useState } from 'react';
import { Button, Text, TextField } from '../../components';
import { AuthFrame } from '../../frame/AuthFrame';
import { FormMessage } from '../../auth/FormMessage';
import { hasPendingInvite } from '../../lib/pendingHref';
import { supabase } from '../../lib/supabase';

type Errors = Partial<Record<keyof VerifyEmailInput, string>>;
type Message = { text: string; tone: 'error' | 'info' } | null;

/** Só aparece quando a confirmação de e-mail está ligada no Supabase. */
export default function VerifyEmailScreen() {
  const router = useRouter();
  const params = useLocalSearchParams<{ email?: string }>();
  const email = params.email ?? '';
  const [code, setCode] = useState('');
  const [errors, setErrors] = useState<Errors>({});
  const [message, setMessage] = useState<Message>(null);
  const [loading, setLoading] = useState(false);
  const [resending, setResending] = useState(false);

  async function handleSubmit() {
    setMessage(null);
    const parsed = verifyEmailSchema.safeParse({ email, code });
    if (!parsed.success) {
      const found = fieldErrors<keyof VerifyEmailInput>(parsed.error);
      setErrors(found);
      if (found.email) {
        setMessage({ text: 'Volte e digite seu e-mail de novo.', tone: 'error' });
      }
      return;
    }
    setErrors({});
    setLoading(true);
    const { error } = await supabase.auth.verifyOtp({
      email: parsed.data.email,
      token: parsed.data.code,
      type: 'email',
    });
    setLoading(false);
    if (error) {
      setMessage({ text: authErrorMessage(error), tone: 'error' });
    }
    // Com sucesso, a sessão abre e o layout leva para o onboarding.
  }

  async function handleResend() {
    setMessage(null);
    setResending(true);
    const { error } = await supabase.auth.resend({ type: 'signup', email });
    setResending(false);
    setMessage(
      error
        ? { text: authErrorMessage(error), tone: 'error' }
        : { text: 'Enviamos um código novo. Confira a caixa de entrada e o spam.', tone: 'info' },
    );
  }

  return (
    <AuthFrame>
      <Text variant="title" accessibilityRole="header">
        Confirme seu e-mail
      </Text>
      <Text>
        {`Enviamos um código de ${OTP_CODE_LENGTH} números para ${email}. Digite o código abaixo.`}
      </Text>
      {/* Limitação conhecida (tarefa 24): o convite fica só na memória desta aba. */}
      {hasPendingInvite() ? (
        <Text color="inkMuted">
          Se fechar esta tela antes de confirmar, abra o link do convite de novo.
        </Text>
      ) : null}
      <TextField
        label="Código"
        value={code}
        onChangeText={setCode}
        error={errors.code}
        keyboardType="number-pad"
        autoComplete="one-time-code"
        textContentType="oneTimeCode"
        onSubmitEditing={handleSubmit}
      />
      <FormMessage message={message?.text ?? null} tone={message?.tone ?? 'info'} />
      <Button label="Confirmar e-mail" onPress={handleSubmit} loading={loading} />
      <Button
        label="Reenviar código"
        variant="secondary"
        onPress={handleResend}
        loading={resending}
      />
      <Button label="Voltar" variant="secondary" onPress={() => router.back()} />
    </AuthFrame>
  );
}
