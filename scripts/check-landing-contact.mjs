// Trava da publicação da web (`pnpm build:web`): a landing pública só sai com um contato válido.
// Todos os botões da página levam ao bloco do programa de fundadoras, e o botão desse bloco só
// aparece com EXPO_PUBLIC_CONTACT_WHATSAPP ou EXPO_PUBLIC_CONTACT_EMAIL (decisão do Lucas,
// 07/11/2026: sem contato, a publicação falha em vez de a página sair sem destino).
//
// As regras espelham readContact (apps/app/src/lib/env.ts): telefone brasileiro (como
// toBrazilE164) ou e-mail. Lê o .env da raiz e o ambiente (o ambiente tem prioridade, como no
// apps/app/app.config.ts).
//
// Uso: node scripts/check-landing-contact.mjs

import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { parseEnv } from 'node:util';

/** Telefone brasileiro válido? Mesma regra do toBrazilE164 (packages/shared/src/school.ts). */
export function isBrazilPhone(input) {
  let digits = input.replace(/\D/g, '');
  if ((input.trim().startsWith('+') || digits.length >= 12) && digits.startsWith('55')) {
    digits = digits.slice(2);
  } else if (digits.startsWith('0')) {
    digits = digits.slice(1);
  }
  return /^[1-9][1-9]([2-8][0-9]{7}|9[0-9]{8})$/.test(digits);
}

/** E-mail com forma de e-mail (a validação de verdade é do Zod, no app). */
export function isEmail(input) {
  return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(input);
}

/** Qual contato a landing vai usar: 'whatsapp', 'email' ou null (sem destino). */
export function landingContact(env) {
  const phone = (env.EXPO_PUBLIC_CONTACT_WHATSAPP ?? '').trim();
  const email = (env.EXPO_PUBLIC_CONTACT_EMAIL ?? '').trim();
  if (phone && isBrazilPhone(phone)) return 'whatsapp';
  if (email && isEmail(email)) return 'email';
  return null;
}

function readEnvFile(path) {
  return existsSync(path) ? parseEnv(readFileSync(path, 'utf8')) : {};
}

if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) {
  const root = join(fileURLToPath(new URL('.', import.meta.url)), '..');
  const env = { ...readEnvFile(join(root, '.env')), ...process.env };
  const contact = landingContact(env);
  if (!contact) {
    console.error(
      [
        'A landing não pode ser publicada sem contato: o botão do programa de fundadoras sumiria',
        'e todos os botões da página levariam a um bloco sem ação.',
        'Preencha EXPO_PUBLIC_CONTACT_WHATSAPP (telefone brasileiro) ou EXPO_PUBLIC_CONTACT_EMAIL',
        'no .env da raiz ou no ambiente do build (veja o .env.example).',
      ].join('\n'),
    );
    process.exit(1);
  }
  console.log(`Contato da landing: ${contact === 'whatsapp' ? 'WhatsApp' : 'e-mail'}.`);
}
