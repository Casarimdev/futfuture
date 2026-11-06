import {
  authErrorMessage,
  emailSchema,
  fieldErrors,
  isPasswordResetDeliveryError,
  otpCodeSchema,
  PASSWORD_RULE_MESSAGE,
  PASSWORD_RESET_SENT_MESSAGE,
  resetPasswordSchema,
  type ResetPasswordInput,
} from '@futfuture/shared';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { useEffect, useState } from 'react';
import { Button, Text, TextField } from '../../components';
import { AuthFrame } from '../../frame/AuthFrame';
import { useAuth } from '../../auth/AuthProvider';
import { FormMessage } from '../../auth/FormMessage';
import { supabase } from '../../lib/supabase';

type Errors = Partial<Record<keyof ResetPasswordInput, string>>;
type Message = { text: string; tone: 'error' | 'info' } | null;

/**
 * Dois passos: (1) e-mail → enviamos um código; (2) código + senha nova.
 * Depois do passo 1 a mensagem é sempre a mesma, exista conta com o e-mail ou não.
 */
export default function ForgotPasswordScreen() {
  const router = useRouter();
  const { setRecoveringPassword } = useAuth();
  const params = useLocalSearchParams<{ email?: string }>();
  const [step, setStep] = useState<'email' | 'code'>('email');
  const [email, setEmail] = useState(params.email ?? '');
  const [code, setCode] = useState('');
  const [password, setPassword] = useState('');
  const [errors, setErrors] = useState<Errors>({});
  const [message, setMessage] = useState<Message>(null);
  const [loading, setLoading] = useState(false);
  // O código já foi aceito (a sessão abriu); falta só salvar a senha nova.
  const [codeAccepted, setCodeAccepted] = useState(false);

  // Saindo da tela, o app volta a seguir a sessão normalmente.
  useEffect(() => () => setRecoveringPassword(false), [setRecoveringPassword]);

  async function sendCode(address: string) {
    setLoading(true);
    const { error } = await supabase.auth.resetPasswordForEmail(address);
    setLoading(false);
    // Qualquer outro erro vira a mensagem neutra, para não revelar se a conta existe.
    if (error && isPasswordResetDeliveryError(error)) {
      setMessage({ text: authErrorMessage(error), tone: 'error' });
      return false;
    }
    setMessage({ text: PASSWORD_RESET_SENT_MESSAGE, tone: 'info' });
    return true;
  }

  async function handleSendCode() {
    setMessage(null);
    const parsed = emailSchema.safeParse(email);
    if (!parsed.success) {
      setErrors({ email: parsed.error.issues[0]?.message });
      return;
    }
    setErrors({});
    setEmail(parsed.data);
    if (await sendCode(parsed.data)) {
      setStep('code');
    }
  }

  async function handleSavePassword() {
    setMessage(null);
    // Código já aceito: só confere a senha nova.
    const schema = codeAccepted ? resetPasswordSchema.omit({ code: true }) : resetPasswordSchema;
    const parsed = schema.safeParse({ email, code, password });
    if (!parsed.success) {
      setErrors(fieldErrors<keyof ResetPasswordInput>(parsed.error));
      return;
    }
    const { password: newPassword } = parsed.data;
    setErrors({});
    setLoading(true);

    if (!codeAccepted) {
      // O código abre a sessão: segura o app nesta tela até salvar a senha.
      setRecoveringPassword(true);
      const { error } = await supabase.auth.verifyOtp({
        email,
        token: otpCodeSchema.parse(code),
        type: 'recovery',
      });
      if (error) {
        setRecoveringPassword(false);
        setLoading(false);
        setMessage({ text: authErrorMessage(error), tone: 'error' });
        return;
      }
      setCodeAccepted(true);
    }

    const { error } = await supabase.auth.updateUser({ password: newPassword });
    setLoading(false);
    if (error) {
      setMessage({ text: authErrorMessage(error), tone: 'error' });
      return;
    }
    // Senha salva e sessão aberta: o layout leva para o início (ou onboarding).
    setRecoveringPassword(false);
  }

  if (step === 'email') {
    return (
      <AuthFrame>
        <Text variant="title" accessibilityRole="header">
          Esqueci a senha
        </Text>
        <Text>
          Digite o e-mail da sua conta. Vamos enviar um código para você criar uma senha nova.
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
          onSubmitEditing={handleSendCode}
        />
        <FormMessage message={message?.text ?? null} tone={message?.tone ?? 'info'} />
        <Button label="Enviar código" onPress={handleSendCode} loading={loading} />
        <Button label="Voltar" variant="secondary" onPress={() => router.back()} />
      </AuthFrame>
    );
  }

  return (
    <AuthFrame>
      <Text variant="title" accessibilityRole="header">
        Criar senha nova
      </Text>
      <FormMessage message={message?.text ?? null} tone={message?.tone ?? 'info'} />
      {codeAccepted ? null : (
        <TextField
          label="Código"
          value={code}
          onChangeText={setCode}
          error={errors.code}
          keyboardType="number-pad"
          autoComplete="one-time-code"
          textContentType="oneTimeCode"
        />
      )}
      <TextField
        label="Senha nova"
        value={password}
        onChangeText={setPassword}
        error={errors.password}
        secureTextEntry
        autoComplete="new-password"
        textContentType="newPassword"
        hint={PASSWORD_RULE_MESSAGE}
        onSubmitEditing={handleSavePassword}
      />
      <Button label="Salvar senha nova" onPress={handleSavePassword} loading={loading} />
      {codeAccepted ? null : (
        <Button
          label="Reenviar código"
          variant="secondary"
          onPress={() => {
            setMessage(null);
            void sendCode(email);
          }}
        />
      )}
      <Button label="Voltar" variant="secondary" onPress={() => router.back()} />
    </AuthFrame>
  );
}
