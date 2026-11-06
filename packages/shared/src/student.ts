import { z } from 'zod';
import { NETWORK_ERROR_MESSAGE, UNKNOWN_ERROR_MESSAGE } from './authErrors';
import { brazilPhoneSchema } from './school';
import type { DbErrorLike } from './schoolErrors';

export const STUDENT_NAME_MAX = 120;

function onlyDigits(value: string): string {
  return value.replace(/\D/g, '');
}

// ---------------------------------------------------------------------------
// CPF
// ---------------------------------------------------------------------------

export const CPF_LENGTH = 11;

/** Confere os dois dígitos verificadores. Recusa os repetidos (000.000.000-00, 111...). */
export function isValidCpf(value: string): boolean {
  const digits = onlyDigits(value);
  if (digits.length !== CPF_LENGTH || /^(\d)\1+$/.test(digits)) return false;
  const checkDigit = (length: number) => {
    let sum = 0;
    for (let i = 0; i < length; i++) sum += Number(digits[i]) * (length + 1 - i);
    const rest = (sum * 10) % 11;
    return rest === 10 ? 0 : rest;
  };
  return checkDigit(9) === Number(digits[9]) && checkDigit(10) === Number(digits[10]);
}

/** Máscara do CPF enquanto digita: "52998224725" → "529.982.247-25". */
export function formatCpfInput(next: string): string {
  const digits = onlyDigits(next).slice(0, CPF_LENGTH);
  const parts = [digits.slice(0, 3), digits.slice(3, 6), digits.slice(6, 9)].filter(Boolean);
  const body = parts.join('.');
  return digits.length > 9 ? `${body}-${digits.slice(9)}` : body;
}

// ---------------------------------------------------------------------------
// Data de nascimento
// ---------------------------------------------------------------------------

export const BIRTH_DATE_MIN_YEAR = 1900;

/** Máscara da data enquanto digita: "10052016" → "10/05/2016". */
export function formatDateInput(next: string): string {
  const digits = onlyDigits(next).slice(0, 8);
  if (digits.length <= 2) return digits;
  if (digits.length <= 4) return `${digits.slice(0, 2)}/${digits.slice(2)}`;
  return `${digits.slice(0, 2)}/${digits.slice(2, 4)}/${digits.slice(4)}`;
}

/** Data de hoje no relógio do aparelho, como "YYYY-MM-DD". */
export function localToday(): string {
  const now = new Date();
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())}`;
}

/**
 * "10/05/2016" → "2016-05-10", ou `null` se não for uma data de verdade, for antes de 1900 ou
 * depois de hoje. `today` ("YYYY-MM-DD") existe para os testes.
 */
export function parseBirthDate(input: string, today: string = localToday()): string | null {
  const match = /^(\d{2})\/(\d{2})\/(\d{4})$/.exec(input.trim());
  if (!match) return null;
  const [, dd = '', mm = '', yyyy = ''] = match;
  const iso = calendarDate(Number(yyyy), Number(mm), Number(dd));
  if (!iso || Number(yyyy) < BIRTH_DATE_MIN_YEAR || iso > today) return null;
  return iso;
}

/** Dia, mês e ano de uma data que existe (31/02 não) → "YYYY-MM-DD"; senão `null`. */
export function calendarDate(year: number, month: number, day: number): string | null {
  const date = new Date(Date.UTC(year, month - 1, day));
  if (
    year < 1000 ||
    year > 9999 ||
    date.getUTCFullYear() !== year ||
    date.getUTCMonth() !== month - 1 ||
    date.getUTCDate() !== day
  ) {
    return null;
  }
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${year}-${pad(month)}-${pad(day)}`;
}

/** "2016-05-10" (como o banco devolve) → "10/05/2016", para pôr no campo. */
export function toDateInput(isoDate: string): string {
  const [yyyy = '', mm = '', dd = ''] = isoDate.split('-');
  return `${dd}/${mm}/${yyyy}`;
}

// ---------------------------------------------------------------------------
// Formulário
// ---------------------------------------------------------------------------

/** Texto opcional: vazio vira `null`. */
const optionalText = z
  .string()
  .trim()
  .transform((value) => (value === '' ? null : value));

// As mensagens nunca repetem o que a pessoa digitou (CPF, telefone, data).
const CPF_INVALID_MESSAGE = 'Esse CPF não confere. Confira os 11 números ou deixe em branco.';

const optionalCpf = optionalText.pipe(
  z.string().transform(onlyDigits).refine(isValidCpf, { message: CPF_INVALID_MESSAGE }).nullable(),
);

const optionalBirthDate = optionalText.pipe(
  z
    .string()
    .transform((value, ctx) => {
      const iso = parseBirthDate(value);
      if (!iso) {
        ctx.addIssue({
          code: 'custom',
          message: 'Digite a data como dia/mês/ano, ex.: 10/05/2016, ou deixe em branco.',
        });
        return z.NEVER;
      }
      return iso;
    })
    .nullable(),
);

const optionalEmail = optionalText.pipe(
  z
    .email('Esse e-mail parece incompleto. Confira ou deixe em branco.')
    .transform((email) => email.toLowerCase())
    .nullable(),
);

function personName(emptyMessage: string) {
  return z
    .string()
    .trim()
    .min(1, emptyMessage)
    .max(STUDENT_NAME_MAX, `O nome pode ter até ${STUDENT_NAME_MAX} letras.`);
}

const studentFields = {
  name: personName('Digite o nome do aluno.'),
  birthDate: optionalBirthDate,
  document: optionalCpf,
  guardianName: personName('Digite o nome do responsável.'),
  guardianPhone: brazilPhoneSchema('Digite o telefone ou WhatsApp do responsável.'),
  guardianEmail: optionalEmail,
  guardianDocument: optionalCpf,
};

/** Cadastro: os dados do aluno e do responsável e a primeira turma. */
export const studentSchema = z.object({
  ...studentFields,
  classGroupId: z.string().min(1, 'Escolha a turma do aluno.'),
});

/** Edição: as turmas mudam por "Adicionar", "Trocar" e "Tirar", fora do formulário. */
export const studentEditSchema = z.object(studentFields);

export type StudentInput = z.input<typeof studentSchema>;
export type StudentData = z.output<typeof studentSchema>;
export type StudentEditInput = z.input<typeof studentEditSchema>;
export type StudentEditData = z.output<typeof studentEditSchema>;

// ---------------------------------------------------------------------------
// Lista: busca, filtro e ordem
// ---------------------------------------------------------------------------

/**
 * Sem acento, em minúsculas, com espaços repetidos juntados e apóstrofo tipográfico (’) como o
 * simples: "João" e "joao" se encontram. Mesmo critério do `normalize_person_name` do banco
 * (casos em test/fixtures/nameNormalizationCases.ts).
 */
export function normalizeForSearch(value: string): string {
  return value
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .toLowerCase()
    .replace(/[’ʼ]/g, "'")
    .replace(/\s+/g, ' ')
    .trim();
}

/**
 * Quão bem `text` casa com a busca, pelo começo das palavras (sem acento nem maiúsculas):
 * 0 o texto começa com ela, 1 alguma palavra começa com ela, `null` não casa. "Ana" acha
 * "Ana Clara" e "Lima Ana", nunca "Juliana" nem "Adriana". Palavra também começa depois de
 * hífen ("9" acha "Sub-9").
 */
export function wordStartScore(text: string, query: string): 0 | 1 | null {
  const needle = normalizeForSearch(query);
  if (needle === '') return 0;
  const normalized = normalizeForSearch(text);
  if (normalized.startsWith(needle)) return 0;
  for (let index = 1; index < normalized.length; index++) {
    const before = normalized[index - 1];
    if ((before === ' ' || before === '-') && normalized.startsWith(needle, index)) return 1;
  }
  return null;
}

/** `text` tem uma palavra que começa com a busca? (ver `wordStartScore`) */
export function matchesWordStart(text: string, query: string): boolean {
  return wordStartScore(text, query) !== null;
}

/** Filtro da lista: todos, só quem está sem turma, ou o id de uma turma. */
export const STUDENT_FILTER_ALL = 'all';
export const STUDENT_FILTER_NONE = 'none';
export type StudentFilter = string;

export interface FilterableStudent {
  name: string;
  /** `null` quando o usuário não pode ver o responsável (coach). */
  guardianName: string | null;
  /** Turmas com matrícula aberta. */
  classGroupIds: readonly string[];
}

/** Acha pelo começo das palavras do nome do aluno ou do responsável e aplica o filtro de turma. */
export function filterStudents<T extends FilterableStudent>(
  students: readonly T[],
  { query, filter }: { query: string; filter: StudentFilter },
): T[] {
  const needle = normalizeForSearch(query);
  return students.filter((student) => {
    if (filter === STUDENT_FILTER_NONE && student.classGroupIds.length > 0) return false;
    if (
      filter !== STUDENT_FILTER_ALL &&
      filter !== STUDENT_FILTER_NONE &&
      !student.classGroupIds.includes(filter)
    ) {
      return false;
    }
    if (needle === '') return true;
    return (
      matchesWordStart(student.name, needle) ||
      (student.guardianName !== null && matchesWordStart(student.guardianName, needle))
    );
  });
}

/** Ordem alfabética em português ("Ágata" junto do "A"). Devolve uma cópia. */
export function sortByName<T extends { name: string }>(items: readonly T[]): T[] {
  return [...items].sort((a, b) => a.name.localeCompare(b.name, 'pt-BR', { sensitivity: 'base' }));
}

/** "1 aluno", "12 alunos". */
export function formatStudentCount(count: number): string {
  return count === 1 ? '1 aluno' : `${count} alunos`;
}

/** Pergunta antes de arquivar uma turma com alunos ativos. */
export function archiveWarningMessage(count: number): string {
  const who = count === 1 ? 'o aluno' : 'os alunos';
  return `Esta turma tem ${formatStudentCount(count)}. Mova ${who} antes ou arquive mesmo assim?`;
}

// ---------------------------------------------------------------------------
// Erros
// ---------------------------------------------------------------------------

/** `hint`s fixos das funções e gatilhos do banco (migração 20261104180000_students). */
const HINT_MESSAGES: Record<string, string> = {
  guardian_phone_taken:
    'Esse telefone já é de outro responsável da escola. Confira o número e tente de novo.',
  already_enrolled: 'O aluno já está nessa turma.',
  not_enrolled: 'O aluno já não está nessa turma. Volte e confira.',
  student_inactive: 'Este aluno está inativo. Reative o aluno antes de colocá-lo numa turma.',
  class_group_archived: 'Essa turma foi arquivada. Escolha outra turma.',
  enrollment_closed:
    'Essa matrícula já foi encerrada. Para voltar, coloque o aluno na turma de novo.',
  student_not_found: 'Não encontramos esse aluno. Volte para a lista e tente de novo.',
  class_group_not_found: 'Não encontramos essa turma. Volte para a lista e tente de novo.',
};

const PERMISSION_DENIED = '42501';
const CHECK_VIOLATION = '23514';
const FOREIGN_KEY_VIOLATION = '23503';

/**
 * Traduz um erro ao gravar um aluno numa frase para o dono. Usa só o `code` e o `hint`: o
 * `message` e o `details` do banco podem trazer o que foi digitado e nunca aparecem.
 * `status` é o da resposta: 0 quando a requisição nem chegou ao servidor.
 */
export function studentErrorMessage(error: DbErrorLike, status?: number): string {
  if (status === 0) {
    return NETWORK_ERROR_MESSAGE;
  }
  const byHint = error.hint ? HINT_MESSAGES[error.hint] : undefined;
  if (byHint) return byHint;
  if (error.code === PERMISSION_DENIED) {
    return 'Só o dono ou um administrador pode mudar os alunos.';
  }
  if (error.code === CHECK_VIOLATION) {
    return 'Confira os dados do aluno e do responsável e tente de novo.';
  }
  if (error.code === FOREIGN_KEY_VIOLATION) {
    return 'Essa turma não existe mais. Volte e escolha outra.';
  }
  return UNKNOWN_ERROR_MESSAGE;
}
