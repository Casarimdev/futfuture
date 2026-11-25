// Trava do `pnpm lint` para a service role do Supabase (ver "Regras de segurança" no CLAUDE.md).
// Ela ignora o RLS, então só pode aparecer em dois lugares:
//   - apps/api/src/system/  (jobs agendados e webhooks de pagamento);
//   - supabase/tests/       (testes de RLS contra o projeto de dev, fora do CI).
// Em qualquer outro arquivo, falha com: SUPABASE_SECRET_KEY, createAdminClient, o módulo
// supabaseAdmin, o cliente `admin` dos testes (import de supabase/tests/helpers) ou uma chave
// sb_secret_ escrita no código. Comentários não contam (dizer "não lê a SUPABASE_SECRET_KEY" pode).
//
// Uso: node scripts/check-service-role.mjs

import { execFileSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

export const ALLOWED_DIRS = ['apps/api/src/system/', 'supabase/tests/'];

/** Arquivos fora dos lugares permitidos que citam a chave de propósito, com o motivo. */
export const EXCEPTIONS = new Map([
  ['apps/api/test/env.test.ts', 'prova que a API não lê a SUPABASE_SECRET_KEY'],
  ['apps/app/__tests__/publicEnv.test.ts', 'prova que a SUPABASE_SECRET_KEY nunca vai para o app'],
  [
    'render.yaml',
    'declara o nome da variável da API da demonstração no Render (sem valor: fica só no painel)',
  ],
  ['scripts/check-service-role.mjs', 'esta checagem'],
  ['scripts/check-service-role.test.mjs', 'testes desta checagem'],
]);

const CHECKED = /\.(ts|tsx|js|jsx|mjs|cjs|json|ya?ml|toml)$|(^|\/)\.env[^/]*$/;

const FORBIDDEN = [
  { pattern: /\bSUPABASE_SECRET_KEY\b/g, what: 'SUPABASE_SECRET_KEY' },
  { pattern: /\bcreateAdminClient\b/g, what: 'createAdminClient' },
  { pattern: /\bsupabaseAdmin\b/g, what: 'o módulo supabaseAdmin' },
  {
    pattern: /supabase\/tests\/helpers/g,
    what: 'o cliente admin dos testes (supabase/tests/helpers)',
  },
  { pattern: /\bsb_secret_[A-Za-z0-9]/g, what: 'uma chave sb_secret_ no código' },
];

/**
 * Troca os comentários (`// …`, `/* … *\/` e, em .env, .yml e .toml, `# …`) por espaços,
 * mantendo as quebras de linha. Textos entre aspas continuam: `process.env['SUPABASE_SECRET_KEY']`
 * é uso de verdade.
 */
export function stripComments(source, { hash = false } = {}) {
  let out = '';
  let index = 0;
  let quote = null;
  const blank = (text) => text.replace(/[^\n]/g, ' ');
  while (index < source.length) {
    const char = source[index];
    if (quote) {
      out += char;
      if (char === '\\') {
        out += source[index + 1] ?? '';
        index += 2;
        continue;
      }
      if (char === quote) quote = null;
      index++;
      continue;
    }
    const two = source.slice(index, index + 2);
    if (!hash && two === '//') {
      const end = source.indexOf('\n', index);
      const stop = end === -1 ? source.length : end;
      out += blank(source.slice(index, stop));
      index = stop;
    } else if (!hash && two === '/*') {
      const end = source.indexOf('*/', index + 2);
      const stop = end === -1 ? source.length : end + 2;
      out += blank(source.slice(index, stop));
      index = stop;
    } else if (hash && char === '#') {
      const end = source.indexOf('\n', index);
      const stop = end === -1 ? source.length : end;
      out += blank(source.slice(index, stop));
      index = stop;
    } else {
      if (char === "'" || char === '"' || char === '`') quote = char;
      out += char;
      index++;
    }
  }
  return out;
}

function isAllowedPath(path) {
  return ALLOWED_DIRS.some((dir) => path.startsWith(dir));
}

/** Usos proibidos num arquivo: `[{ line, what }]`. `path` com barras normais, relativo à raiz. */
export function findViolations(path, source) {
  if (isAllowedPath(path) || EXCEPTIONS.has(path)) return [];
  const isEnv = /(^|\/)\.env[^/]*$/.test(path);
  const code = stripComments(source, { hash: isEnv || /\.(ya?ml|toml)$/.test(path) });
  const violations = [];
  for (const { pattern, what } of FORBIDDEN) {
    for (const match of code.matchAll(pattern)) {
      const line = code.slice(0, match.index).split('\n').length;
      // No .env.example só o nome da variável, sem valor (o CLAUDE.md pede o nome lá).
      if (isEnv && what === 'SUPABASE_SECRET_KEY') {
        const text = code.split('\n')[line - 1] ?? '';
        if (path.endsWith('.env.example') && /^\s*SUPABASE_SECRET_KEY=\s*$/.test(text)) continue;
      }
      violations.push({ line, what });
    }
  }
  return violations;
}

/** Arquivos do Git (versionados e novos não ignorados). O `.env` de verdade fica de fora. */
export function repositoryFiles(cwd = process.cwd()) {
  const output = execFileSync('git', ['ls-files', '--cached', '--others', '--exclude-standard'], {
    cwd,
    encoding: 'utf8',
  });
  return output.split('\n').filter((path) => path && CHECKED.test(path));
}

export function checkServiceRole(files, read = (path) => readFileSync(path, 'utf8')) {
  const errors = [];
  for (const path of files) {
    let source;
    try {
      source = read(path);
    } catch {
      continue; // apagado e ainda não commitado
    }
    for (const { line, what } of findViolations(path, source)) {
      errors.push(
        `${path}:${line}: ${what} fora de ${ALLOWED_DIRS.join(' e ')}. A service role só pode ` +
          'ser usada nos jobs e webhooks (apps/api/src/system/) e nos testes de RLS (supabase/tests/).',
      );
    }
  }
  return errors;
}

if (process.argv[1] && resolve(fileURLToPath(import.meta.url)) === resolve(process.argv[1])) {
  const errors = checkServiceRole(repositoryFiles());
  for (const error of errors) console.error(error);
  if (errors.length > 0) process.exit(1);
  console.log('Service role só em apps/api/src/system/ e supabase/tests/.');
}
