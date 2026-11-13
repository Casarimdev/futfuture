import { NETWORK_ERROR_MESSAGE, UNKNOWN_ERROR_MESSAGE } from '../authErrors';
import { STUDENT_NAME_MAX } from '../student';
import { IMPORT_MAX_FILE_BYTES, IMPORT_MAX_ROWS, ImportFileError } from './errors';
import type { ImportRowError, ImportRowWarning } from './validate';

const ROW_ERROR_MESSAGES: Record<ImportRowError, string> = {
  name_missing: 'Falta o nome do aluno.',
  name_invalid:
    'O nome do aluno tem número ou símbolo. Use só letras, espaço, hífen, apóstrofo e ponto.',
  name_too_long: `O nome do aluno pode ter até ${STUDENT_NAME_MAX} letras.`,
  guardian_name_missing: 'Falta o nome do responsável.',
  guardian_name_invalid:
    'O nome do responsável tem número ou símbolo. Use só letras, espaço, hífen, apóstrofo e ponto.',
  guardian_name_too_long: `O nome do responsável pode ter até ${STUDENT_NAME_MAX} letras.`,
  phone_missing: 'Falta o telefone do responsável.',
  phone_invalid: 'Telefone não reconhecido. Use o DDD, ex.: (12) 99123-4567.',
  birth_date_invalid:
    'Data de nascimento não reconhecida. Use dia/mês/ano, ex.: 10/05/2016, ou deixe em branco.',
  birth_date_future: 'A data de nascimento está no futuro. Confira o ano.',
  class_group_unresolved: 'Escolha a turma deste aluno ou deixe sem turma.',
};

/** Códigos que o banco devolve por linha (migração 20261105120000_student_imports). */
const DB_ROW_MESSAGES: Record<string, string> = {
  class_group_archived: 'A turma foi arquivada. Escolha outra turma e importe esta linha de novo.',
  class_group_not_found:
    'A turma não existe mais. Escolha outra turma e importe esta linha de novo.',
  student_inactive: 'O aluno está inativo. Reative o aluno pela lista.',
  invalid_data: 'Confira os dados desta linha e importe de novo.',
  permission_denied: 'Só o dono ou um administrador pode importar alunos.',
};

/** Frase de um erro de linha, da prévia ou do banco. */
export function importRowErrorMessage(code: string): string {
  return (
    ROW_ERROR_MESSAGES[code as ImportRowError] ??
    DB_ROW_MESSAGES[code] ??
    'Não deu para salvar esta linha. Tente importar de novo.'
  );
}

const ROW_WARNING_MESSAGES: Record<ImportRowWarning, string> = {
  name_first_only: 'Só o primeiro nome do aluno. Se puder, complete com o sobrenome.',
  guardian_name_conflict:
    'Este telefone aparece com outro nome de responsável na planilha. Fica um responsável só, com o nome da primeira linha.',
  guardian_existing_name:
    'Este telefone já é de um responsável cadastrado com outro nome. Fica o cadastro que já existe.',
};

export function importRowWarningMessage(code: ImportRowWarning): string {
  return ROW_WARNING_MESSAGES[code];
}

/** Avisos da planilha inteira, mostrados no topo da prévia. */
export const IMPORT_NOTICES = {
  tuitionIgnored:
    'Os valores de mensalidade não entram aqui. Depois de importar os alunos, use Importar mensalidades com a mesma planilha.',
  documentIgnored: 'A coluna de CPF ou documento foi ignorada: não precisamos dela agora.',
  templateExamples: 'As linhas de exemplo do modelo foram ignoradas.',
} as const;

export function tooManyRowsMessage(count: number): string {
  return `A planilha tem ${count} linhas; o limite é ${IMPORT_MAX_ROWS} por vez. Divida em partes e importe uma de cada vez.`;
}

const SAVE_AS_MESSAGE = 'Salve a planilha como .xlsx ou CSV e tente de novo.';

/** Frase para um problema com o arquivo inteiro. */
export function importFileErrorMessage(error: unknown): string {
  if (!(error instanceof ImportFileError)) {
    return `Não conseguimos ler esse arquivo. ${SAVE_AS_MESSAGE}`;
  }
  switch (error.code) {
    case 'file_too_large':
      return `O arquivo passa de ${IMPORT_MAX_FILE_BYTES / 1024 / 1024} MB. Deixe só a aba dos alunos, salve como .xlsx ou CSV e tente de novo.`;
    case 'file_empty':
      return 'A planilha está vazia. Confira se escolheu o arquivo certo.';
    case 'not_a_spreadsheet':
      return SAVE_AS_MESSAGE;
    case 'file_corrupt':
      return `Não conseguimos ler esse arquivo. ${SAVE_AS_MESSAGE}`;
    case 'uncompressed_too_large':
      return 'A planilha é grande demais para ler no aparelho. Deixe só a aba dos alunos e tente de novo.';
    case 'too_many_rows':
      return tooManyRowsMessage(error.rowCount ?? 0);
  }
}

/** Erros da chamada à API de importação (o corpo de erro traz só um código). */
export function importRequestErrorMessage(code: string | null, status: number): string {
  if (status === 0) return NETWORK_ERROR_MESSAGE;
  if (status === 401) return 'Sua sessão expirou. Entre de novo.';
  if (code === 'forbidden') return 'Só o dono ou um administrador pode importar alunos.';
  if (code === 'import_too_many_rows') {
    return `O limite é ${IMPORT_MAX_ROWS} linhas por vez. Divida a planilha em partes e importe uma de cada vez.`;
  }
  if (code === 'invalid_request') {
    return 'Algumas linhas mudaram desde a prévia. Volte, confira e tente de novo.';
  }
  return UNKNOWN_ERROR_MESSAGE;
}
