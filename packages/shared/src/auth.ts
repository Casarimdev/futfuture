import { z } from 'zod';

/**
 * Mesma regra do painel do Supabase (Authentication › Email): "Minimum password length" 8 e
 * "Password requirements" letras e números.
 */
export const PASSWORD_MIN_LENGTH = 8;

/** Dica embaixo do campo de senha e erro quando a senha não segue a regra. */
export const PASSWORD_RULE_MESSAGE = `Use pelo menos ${PASSWORD_MIN_LENGTH} caracteres, com letras e números.`;

/** Tamanho do código enviado por e-mail (Authentication › Email OTP length). */
export const OTP_CODE_LENGTH = 6;

export const emailSchema = z
  .string()
  .trim()
  .min(1, 'Digite seu e-mail.')
  .pipe(z.email('Esse e-mail parece incompleto. Confira e tente de novo.'))
  .transform((email) => email.toLowerCase());

export const passwordSchema = z
  .string()
  .min(1, 'Digite sua senha.')
  .min(PASSWORD_MIN_LENGTH, PASSWORD_RULE_MESSAGE)
  // "Letras e números" do Supabase: pelo menos uma letra (a-z, A-Z) e um dígito.
  .regex(/[a-zA-Z]/, PASSWORD_RULE_MESSAGE)
  .regex(/[0-9]/, PASSWORD_RULE_MESSAGE);

export const otpCodeSchema = z
  .string()
  .transform((code) => code.replace(/\s/g, ''))
  .pipe(
    z
      .string()
      .min(1, 'Digite o código que enviamos para o seu e-mail.')
      .regex(
        new RegExp(`^[0-9]{${OTP_CODE_LENGTH}}$`),
        `O código tem ${OTP_CODE_LENGTH} números. Confira no e-mail e tente de novo.`,
      ),
  );

export const signInSchema = z.object({
  email: emailSchema,
  // No login não cobramos o tamanho mínimo: a senha pode ser de antes da regra.
  password: z.string().min(1, 'Digite sua senha.'),
});

export const signUpSchema = z.object({
  email: emailSchema,
  password: passwordSchema,
});

export const verifyEmailSchema = z.object({
  email: emailSchema,
  code: otpCodeSchema,
});

export const resetPasswordSchema = z.object({
  email: emailSchema,
  code: otpCodeSchema,
  password: passwordSchema,
});

export type SignInInput = z.infer<typeof signInSchema>;
export type SignUpInput = z.infer<typeof signUpSchema>;
export type VerifyEmailInput = z.infer<typeof verifyEmailSchema>;
export type ResetPasswordInput = z.infer<typeof resetPasswordSchema>;

/** Erros de validação por campo, com a primeira mensagem de cada um (para mostrar no TextField). */
export function fieldErrors<T extends string>(error: z.ZodError): Partial<Record<T, string>> {
  const errors: Partial<Record<T, string>> = {};
  for (const issue of error.issues) {
    const field = issue.path[0];
    if (typeof field === 'string' && !(field in errors)) {
      errors[field as T] = issue.message;
    }
  }
  return errors;
}
