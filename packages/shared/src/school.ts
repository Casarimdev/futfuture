import { z } from 'zod';
import { memberFullNameSchema } from './team';

/** As 27 unidades da federação, pela sigla. */
export const BRAZIL_STATES = [
  'AC',
  'AL',
  'AP',
  'AM',
  'BA',
  'CE',
  'DF',
  'ES',
  'GO',
  'MA',
  'MT',
  'MS',
  'MG',
  'PA',
  'PB',
  'PR',
  'PE',
  'PI',
  'RJ',
  'RN',
  'RS',
  'RO',
  'RR',
  'SC',
  'SP',
  'SE',
  'TO',
] as const;

export const PHONE_INVALID_MESSAGE =
  'Esse telefone parece incompleto. Digite com o DDD, ex.: (12) 99123-4567.';

/**
 * Telefone brasileiro em E.164 (`+5512991234567`), ou `null` se não for um número válido.
 * Aceita com ou sem máscara, com `+55`/`55` na frente ou com o 0 de longa distância.
 */
export function toBrazilE164(input: string): string | null {
  let digits = input.replace(/\D/g, '');
  if ((input.trim().startsWith('+') || digits.length >= 12) && digits.startsWith('55')) {
    digits = digits.slice(2);
  } else if (digits.startsWith('0')) {
    digits = digits.slice(1);
  }
  // DDD sem zero (11 a 99) + fixo de 8 dígitos ou celular de 9 começando por 9.
  if (!/^[1-9][1-9]([2-8][0-9]{7}|9[0-9]{8})$/.test(digits)) {
    return null;
  }
  return `+55${digits}`;
}

/** Telefone brasileiro obrigatório, que sai em E.164. `emptyMessage` diz de quem é o telefone. */
export function brazilPhoneSchema(emptyMessage: string) {
  return z
    .string()
    .trim()
    .min(1, emptyMessage)
    .transform((phone, ctx) => {
      const e164 = toBrazilE164(phone);
      if (!e164) {
        ctx.addIssue({ code: 'custom', message: PHONE_INVALID_MESSAGE });
        return z.NEVER;
      }
      return e164;
    });
}

export const phoneSchema = brazilPhoneSchema('Digite o telefone ou WhatsApp da escola.');

/** Texto opcional: vazio vira `null`. */
const optionalText = z
  .string()
  .trim()
  .transform((value) => (value === '' ? null : value));

export const stateSchema = optionalText.pipe(
  z
    .string()
    .transform((value) => value.toUpperCase())
    .refine((value) => (BRAZIL_STATES as readonly string[]).includes(value), {
      message: 'Digite a sigla do estado com 2 letras, ex.: SP.',
    })
    .nullable(),
);

export const createSchoolSchema = z.object({
  /** Nome completo do dono (o apelido fica para "Meus dados"). */
  ownerFullName: memberFullNameSchema,
  name: z.string().trim().min(1, 'Digite o nome da escola.'),
  phone: phoneSchema,
  city: optionalText,
  state: stateSchema,
});

export type CreateSchoolInput = z.input<typeof createSchoolSchema>;
export type CreateSchoolData = z.output<typeof createSchoolSchema>;

/**
 * Saudação do topo do início pela hora no fuso da escola (`schools.timezone`): "Bom dia" até
 * 11h59, "Boa tarde" até 17h59, "Boa noite" depois (e de madrugada).
 */
export function greeting(timeZone: string, now: Date = new Date()): string {
  const hour = Number(
    new Intl.DateTimeFormat('en-GB', { timeZone, hour: '2-digit', hourCycle: 'h23' }).format(now),
  );
  if (hour >= 5 && hour < 12) return 'Bom dia';
  if (hour >= 12 && hour < 18) return 'Boa tarde';
  return 'Boa noite';
}
