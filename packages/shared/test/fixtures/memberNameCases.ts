/**
 * Casos do nome e do apelido de quem está na equipe, usados nos dois lados: `memberNameSchema`
 * (shared) e `member_names` (banco, `supabase/tests/member-names.test.ts`). Se um mudar, o outro
 * tem que mudar junto, senão a tela aceita o que o banco recusa (ou o contrário).
 *
 * Resultado: o texto limpo, ou o hint do banco que o caso recebe.
 */
const NBSP = String.fromCharCode(0x00a0);
const IDEOGRAPHIC_SPACE = String.fromCharCode(0x3000);
const BELL = String.fromCharCode(0x0007);
const C1_CONTROL = String.fromCharCode(0x0085);
const ROCKET = String.fromCodePoint(0x1f680); // 2 unidades no JavaScript, 1 letra no Postgres

export type MemberNameHint =
  | 'member_full_name_missing'
  | 'member_full_name_short'
  | 'member_full_name_too_long'
  | 'member_name_invalid'
  | 'member_nickname_invalid'
  | 'member_nickname_too_long';

export interface MemberNameCase {
  label: string;
  fullName: string;
  nickname: string;
  expected: { fullName: string; nickname: string | null } | { hint: MemberNameHint };
}

export const MEMBER_NAME_CASES: readonly MemberNameCase[] = [
  {
    label: 'nome e apelido comuns',
    fullName: 'Leonardo Souza',
    nickname: 'Prof. Léo',
    expected: { fullName: 'Leonardo Souza', nickname: 'Prof. Léo' },
  },
  {
    label: 'espaços nas pontas e repetidos',
    fullName: '  Ana   Luísa  Prado ',
    nickname: '  Tia   Ana ',
    expected: { fullName: 'Ana Luísa Prado', nickname: 'Tia Ana' },
  },
  {
    label: 'tabulação e quebra de linha',
    fullName: 'José\tCarlos\nLima',
    nickname: '\t',
    expected: { fullName: 'José Carlos Lima', nickname: null },
  },
  {
    label: 'espaço que não quebra e espaço ideográfico',
    fullName: `Maria${NBSP}Clara${IDEOGRAPHIC_SPACE}Dias`,
    nickname: `Ma${NBSP}${NBSP}Cla`,
    expected: { fullName: 'Maria Clara Dias', nickname: 'Ma Cla' },
  },
  {
    label: 'apelido vazio vira nulo',
    fullName: 'Pedro Alves',
    nickname: '',
    expected: { fullName: 'Pedro Alves', nickname: null },
  },
  {
    label: 'nome com 120 letras (com acento e emoji)',
    fullName: `${'á'.repeat(58)} ${ROCKET}${'b'.repeat(60)}`,
    nickname: `${ROCKET}${'c'.repeat(29)}`,
    expected: {
      fullName: `${'á'.repeat(58)} ${ROCKET}${'b'.repeat(60)}`,
      nickname: `${ROCKET}${'c'.repeat(29)}`,
    },
  },
  {
    label: 'nome vazio',
    fullName: '',
    nickname: '',
    expected: { hint: 'member_full_name_missing' },
  },
  {
    label: 'nome só com espaços',
    fullName: `  \t${NBSP} `,
    nickname: '',
    expected: { hint: 'member_full_name_missing' },
  },
  {
    label: 'uma palavra só',
    fullName: '  Léo ',
    nickname: '',
    expected: { hint: 'member_full_name_short' },
  },
  {
    label: 'nome com 121 letras',
    fullName: `${'á'.repeat(59)} ${ROCKET}${'b'.repeat(60)}`,
    nickname: '',
    expected: { hint: 'member_full_name_too_long' },
  },
  {
    label: 'apelido com 31 letras',
    fullName: 'Pedro Alves',
    nickname: `${ROCKET}${'c'.repeat(30)}`,
    expected: { hint: 'member_nickname_too_long' },
  },
  {
    label: 'caractere de controle no nome',
    fullName: `Pedro${BELL} Alves`,
    nickname: '',
    expected: { hint: 'member_name_invalid' },
  },
  {
    label: 'caractere de controle C1 no apelido',
    fullName: 'Pedro Alves',
    nickname: `Pe${C1_CONTROL}`,
    expected: { hint: 'member_nickname_invalid' },
  },
];
