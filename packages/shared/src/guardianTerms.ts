import { z } from 'zod';

// Termos, privacidade e consentimento de mensagens da página do responsável (tarefa 17,
// bloco 5).
//
// RASCUNHO PARA REVISÃO DE ADVOGADO. Estes textos foram escritos para o piloto e ainda não
// foram revisados (ver docs/fase-1-tarefas.md, "Fora do código"). A página mostra o selo
// "Texto provisório" enquanto `GUARDIAN_TERMS_DRAFT` for verdadeiro.
//
// As versões são as mesmas das funções guardian_terms_version() e
// guardian_whatsapp_consent_version() do banco (um teste confere). Texto novo = versão nova =
// migração nova; quem aceitou a versão antiga aceita de novo no próximo acesso.

export const GUARDIAN_TERMS_VERSION = 'rascunho-2026-11-17';
export const GUARDIAN_WHATSAPP_CONSENT_VERSION = 'rascunho-2026-11-17';

/** Enquanto o advogado não revisar: a página mostra "Texto provisório". */
export const GUARDIAN_TERMS_DRAFT = true;

export interface TermsSection {
  title: string;
  paragraphs: readonly string[];
}

/** Termos de uso da página do responsável (rascunho). `{escola}` vira o nome da escola. */
export const GUARDIAN_TERMS_OF_USE: TermsSection = {
  title: 'Termos de uso',
  paragraphs: [
    'Esta página é da {escola} e funciona pelo FUTFuture, o sistema que a escola usa para organizar turmas, chamada e mensalidades.',
    'O link desta página é pessoal: ele mostra as mensalidades, a presença e os comunicados dos seus filhos na escola. Não repasse o link. Cada link vale por 30 dias; depois disso, use o da mensagem mais recente ou peça um novo para a escola.',
    'O pagamento pelo Pix vai direto para a conta da escola. Dúvidas sobre valores, vencimentos ou descontos são resolvidas com a escola.',
    'A escola pode desativar os links a qualquer momento, por exemplo quando o telefone do responsável muda.',
  ],
};

/** Política de privacidade da página do responsável (rascunho). */
export const GUARDIAN_PRIVACY_POLICY: TermsSection = {
  title: 'Política de privacidade',
  paragraphs: [
    'A {escola} é a responsável pelos dados dos alunos e dos responsáveis (controladora, pela LGPD). O FUTFuture trata esses dados em nome da escola (operador), só para o funcionamento do sistema.',
    'Esta página mostra só o necessário: o primeiro nome dos alunos, as mensalidades, a presença do mês e os comunicados. CPF, data de nascimento e observações não aparecem aqui.',
    'Guardamos a data e a versão do seu aceite destes termos e da sua escolha sobre as mensagens pelo WhatsApp. Não guardamos o endereço de internet (IP) nem o aparelho usado.',
    'Para corrigir dados, pedir uma cópia ou pedir que sejam apagados, fale com a escola.',
  ],
};

/** O que o responsável autoriza ao marcar as mensagens pelo WhatsApp (rascunho). */
export const GUARDIAN_WHATSAPP_CONSENT_TEXT =
  'Quero receber mensagens da {escola} pelo WhatsApp: lembretes de mensalidade e comunicados. Posso parar quando quiser.';

/** `{escola}` → nome da escola. */
export function fillSchoolName(text: string, schoolName: string): string {
  return text.replaceAll('{escola}', schoolName.trim());
}

/** Estado do consentimento que a página recebe (guardian_page_access). */
export const guardianConsentSchema = z.object({
  termsVersion: z.string(),
  termsAccepted: z.boolean(),
  whatsappVersion: z.string(),
  whatsappAllowed: z.boolean(),
});

export type GuardianConsent = z.infer<typeof guardianConsentSchema>;

/**
 * Corpo do POST /guardian-page/consent. `termsVersion`: a versão que a página mostrou (o aceite).
 * `whatsapp`: autorizar (`true`) ou parar (`false`). Pelo menos um dos dois.
 */
export const guardianConsentRequestSchema = z
  .object({
    token: z.string().max(128),
    termsVersion: z.string().max(40).optional(),
    whatsapp: z.boolean().optional(),
  })
  .strict()
  .refine((body) => body.termsVersion !== undefined || body.whatsapp !== undefined);

export type GuardianConsentRequest = z.infer<typeof guardianConsentRequestSchema>;

/** Resposta do POST /guardian-page/consent. */
export const guardianConsentResultSchema = z.object({
  termsAccepted: z.boolean(),
  whatsappAllowed: z.boolean(),
});

export type GuardianConsentResult = z.infer<typeof guardianConsentResultSchema>;

export const GUARDIAN_CONSENT_MESSAGES = {
  title: 'Antes de continuar',
  intro: 'Para ver as mensalidades, a presença e os comunicados, leia e aceite os termos.',
  draft: 'Texto provisório',
  acceptLabel: 'Li e aceito os termos de uso e a política de privacidade',
  acceptRequired:
    'Para continuar, marque que leu e aceita os termos de uso e a política de privacidade.',
  continue: 'Aceitar e continuar',
  termsOutdated: 'Os termos mudaram. Atualize a página e leia de novo.',
  whatsappTitle: 'Mensagens pelo WhatsApp',
  whatsappOn: 'Você recebe lembretes de mensalidade e comunicados da escola pelo WhatsApp.',
  whatsappOff:
    'Você não recebe mensagens automáticas da escola pelo WhatsApp. A escola ainda pode falar com você direto.',
  whatsappAllow: 'Receber pelo WhatsApp',
  whatsappStop: 'Parar de receber',
  whatsappStopConfirmTitle: 'Parar de receber pelo WhatsApp?',
  whatsappStopConfirmText:
    'Os lembretes de mensalidade e os avisos de comunicado deixam de chegar pelo WhatsApp. Esta página continua mostrando tudo.',
  whatsappAllowed: 'Pronto: você vai receber as mensagens da escola pelo WhatsApp.',
  whatsappStopped: 'Pronto: as mensagens automáticas pelo WhatsApp pararam.',
  unknown: 'Não conseguimos salvar agora. Tente de novo em alguns minutos.',
  network: 'Sem conexão com a internet. Confira a conexão e tente de novo.',
} as const;
