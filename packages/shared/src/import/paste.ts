import type { RawStudentRow } from './columns';

// Telefone no meio do texto: +55 opcional, DDD com ou sem parênteses, 8 ou 9 dígitos com
// espaço, ponto ou hífen no meio. Ex.: "(11) 91234-5678", "11912345678", "+55 11 9 1234-5678".
const PHONE_IN_TEXT = /(?:\+?\s*55[\s.-]*)?\(?0?\d{2}\)?[\s.-]*(?:9[\s.-]*)?\d{4}[\s.-]*\d{4}/;

// Separadores entre as partes. O hífen só separa com espaço dos dois lados (Ana-Luísa fica).
const PART_SEPARATOR = /\s+[-–—]+\s+|\s*[–—|;,\t/]\s*/;

// Quem é o responsável: "mãe Maria", "Pai: José", "resp. Ana", "avó Rita".
const GUARDIAN_PREFIX =
  /^(?:m[aã]e|pai|resp\.?|respons[aá]vel|av[oóô]|tia|tio|madrasta|padrasto)(?=[\s:.-]|$)[\s:.-]*/i;

// Marcador de lista no começo da linha: "1.", "2)", "-", "•", "*".
const LIST_MARKER = /^\s*(?:\d{1,3}\s*[.)-]|[-•*])\s+/;

/**
 * Lista colada, uma pessoa por linha, como vem do WhatsApp:
 * `João Silva - (11) 91234-5678 - mãe Maria`. A ordem das partes é livre: o telefone é achado
 * pelo formato, o responsável pela palavra (mãe, pai, resp.) ou, sem ela, por ser a segunda parte.
 */
export function parsePastedList(text: string): RawStudentRow[] {
  const rows: RawStudentRow[] = [];
  text.split(/\r\n|\r|\n/).forEach((original, index) => {
    const line = original.replace(LIST_MARKER, '').trim();
    if (line === '') return;

    const phoneMatch = PHONE_IN_TEXT.exec(line);
    const phone = phoneMatch ? phoneMatch[0].trim() : '';
    const rest = phoneMatch
      ? line.slice(0, phoneMatch.index) +
        ' - ' +
        line.slice(phoneMatch.index + phoneMatch[0].length)
      : line;

    const parts = rest
      .split(PART_SEPARATOR)
      .map((part) => part.replace(/^[\s-]+|[\s-]+$/g, '').trim())
      .filter(Boolean);

    let guardianName = '';
    const others: string[] = [];
    for (const part of parts) {
      const unwrapped = part.replace(/^\((.*)\)$/, '$1');
      if (!guardianName && GUARDIAN_PREFIX.test(unwrapped)) {
        // "mãe" sozinha, sem nome, fica vazia e vira erro na validação.
        guardianName = unwrapped.replace(GUARDIAN_PREFIX, '').trim();
      } else {
        others.push(part);
      }
    }
    if (!guardianName && others.length > 1) guardianName = others[1]!;

    rows.push({
      line: index + 1,
      name: others[0] ?? '',
      guardianName,
      guardianPhone: phone,
      classGroupName: null,
      birthDate: null,
    });
  });
  return rows;
}
