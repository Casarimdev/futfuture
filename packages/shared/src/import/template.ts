import { toBrazilE164 } from '../school';
import { normalizeForSearch } from '../student';

/** Colunas do modelo, nesta ordem. Obrigatórias: as três primeiras. */
export const TEMPLATE_COLUMNS = [
  'Nome do aluno',
  'Nome do responsável',
  'Telefone do responsável (WhatsApp)',
  'Turma',
  'Data de nascimento',
  'Valor da mensalidade',
] as const;

export const TEMPLATE_REQUIRED_COLUMNS = 3;

/**
 * As duas linhas de exemplo do modelo (fictícias). Se o dono esquecer de apagar, a importação
 * reconhece pelo nome e telefone e ignora, com aviso.
 */
export const TEMPLATE_EXAMPLES = [
  [
    'Exemplo Lucas Andrade',
    'Exemplo Carla Andrade',
    '(12) 99999-0001',
    'Sub-9',
    '10/05/2016',
    '150,00',
  ],
  [
    'Exemplo Bia Moreira',
    'Exemplo Paulo Moreira',
    '(12) 99999-0002',
    'Sub-11',
    '22/08/2014',
    '150,00',
  ],
] as const;

const TEMPLATE_EXAMPLE_KEYS = new Set(
  TEMPLATE_EXAMPLES.map(([name, , phone]) => `${normalizeForSearch(name)}|${toBrazilE164(phone)}`),
);

/** A linha é um dos exemplos do modelo? `phone` em E.164. */
export function isTemplateExample(name: string, phone: string | null): boolean {
  return phone !== null && TEMPLATE_EXAMPLE_KEYS.has(`${normalizeForSearch(name)}|${phone}`);
}

const BOM = String.fromCharCode(0xfeff);

function csvField(value: string): string {
  return /[;"\r\n]/.test(value) ? `"${value.replace(/"/g, '""')}"` : value;
}

/**
 * O modelo como CSV que o Excel em português abre direto: UTF-8 com BOM (para os acentos),
 * separado por `;` e com quebra de linha CRLF.
 */
export function buildTemplateCsv(): string {
  const lines = [TEMPLATE_COLUMNS, ...TEMPLATE_EXAMPLES].map((row) => row.map(csvField).join(';'));
  return `${BOM}${lines.join('\r\n')}\r\n`;
}

export const TEMPLATE_FILE_NAME = 'modelo-alunos-futfuture.csv';
