/**
 * Casos do nome normalizado, usados nos dois lados: `normalizeForSearch` (shared) e
 * `normalize_person_name` (banco, `supabase/tests/imports.test.ts`). Se um mudar, o outro tem
 * que mudar junto, senão a prévia e o banco discordam sobre o que é "já cadastrado".
 */
const RIGHT_QUOTE = String.fromCharCode(0x2019); // ’
const MODIFIER_APOSTROPHE = String.fromCharCode(0x02bc); // ʼ

export const NAME_NORMALIZATION_CASES: readonly (readonly [input: string, expected: string])[] = [
  ['João', 'joao'],
  ['JOÃO DA SILVA', 'joao da silva'],
  ['Conceição', 'conceicao'],
  ['Ângelo Pôrto Müller', 'angelo porto muller'],
  ['Ñandú', 'nandu'],
  ['  Ana   Luísa  ', 'ana luisa'],
  ['José\tCarlos', 'jose carlos'],
  ['Ana-Luísa', 'ana-luisa'],
  ["D'Ávila", "d'avila"],
  [`D${RIGHT_QUOTE}Ávila`, "d'avila"],
  [`D${MODIFIER_APOSTROPHE}Ávila`, "d'avila"],
  ['João P. Silva', 'joao p. silva'],
];
