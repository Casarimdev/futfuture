// Trava do `pnpm lint` para supabase/migrations: falha com `pg_catalog.` antes de greatest, least,
// coalesce ou nullif fora de comentário. Essas quatro são construções do SQL, não funções: escritas
// assim, a migração aplica sem erro (o corpo de uma função plpgsql só é conferido ao rodar) e quebra
// depois, com erro 42883. Aconteceu nas tarefas 7 e 23.
//
// Uso: node scripts/check-migrations.mjs [pasta]   (padrão: supabase/migrations)

import { readdirSync, readFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

/**
 * Migrações já aplicadas que têm o erro e não podem mais mudar (o banco guarda o que rodou).
 * Cada uma diz qual migração a corrigiu.
 */
export const EXCEPTIONS = new Map([
  ['20261104180000_students.sql', 'corrigida por 20261104190000_students_fix_greatest.sql'],
  [
    '20261105210000_attendance_history.sql',
    'corrigida por 20261105220000_attendance_history_fix_greatest.sql',
  ],
]);

const FORBIDDEN = /\bpg_catalog\s*\.\s*(greatest|least|coalesce|nullif)\s*\(/gi;

/**
 * Troca comentários (`-- …` e `/* … *\/`) e textos entre aspas simples por espaços, mantendo as
 * quebras de linha (para o número da linha continuar certo). O corpo das funções (`$$ … $$`) é
 * código e continua sendo conferido.
 */
export function stripCommentsAndStrings(sql) {
  let out = '';
  let index = 0;
  const blank = (text) => text.replace(/[^\n]/g, ' ');
  while (index < sql.length) {
    const rest = sql.slice(index, index + 2);
    if (rest === '--') {
      const end = sql.indexOf('\n', index);
      const stop = end === -1 ? sql.length : end;
      out += blank(sql.slice(index, stop));
      index = stop;
    } else if (rest === '/*') {
      const end = sql.indexOf('*/', index + 2);
      const stop = end === -1 ? sql.length : end + 2;
      out += blank(sql.slice(index, stop));
      index = stop;
    } else if (sql[index] === "'") {
      // '' dentro do texto é uma aspa escapada.
      let stop = index + 1;
      while (stop < sql.length) {
        if (sql[stop] === "'" && sql[stop + 1] === "'") stop += 2;
        else if (sql[stop] === "'") break;
        else stop++;
      }
      stop = Math.min(stop + 1, sql.length);
      out += blank(sql.slice(index, stop));
      index = stop;
    } else {
      out += sql[index];
      index++;
    }
  }
  return out;
}

/** Ocorrências proibidas num SQL: `[{ line, text }]`. */
export function findViolations(sql) {
  const code = stripCommentsAndStrings(sql);
  const violations = [];
  for (const match of code.matchAll(FORBIDDEN)) {
    const line = code.slice(0, match.index).split('\n').length;
    violations.push({ line, text: match[0].replace(/\s+/g, '') });
  }
  return violations;
}

/** Confere todos os .sql da pasta, menos as exceções. Devolve as mensagens de erro. */
export function checkMigrations(dir) {
  const errors = [];
  for (const name of readdirSync(dir)
    .filter((file) => file.endsWith('.sql'))
    .sort()) {
    if (EXCEPTIONS.has(name)) continue;
    for (const { line, text } of findViolations(readFileSync(join(dir, name), 'utf8'))) {
      errors.push(
        `${join(dir, name)}:${line}: ${text} — escreva sem "pg_catalog." ` +
          '(greatest, least, coalesce e nullif são construções do SQL, não funções).',
      );
    }
  }
  return errors;
}

if (process.argv[1] && resolve(fileURLToPath(import.meta.url)) === resolve(process.argv[1])) {
  const dir = process.argv[2] ?? join('supabase', 'migrations');
  const errors = checkMigrations(dir);
  for (const error of errors) console.error(error);
  if (errors.length > 0) process.exit(1);
  console.log('Migrações sem pg_catalog.greatest/least/coalesce/nullif.');
}
