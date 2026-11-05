/**
 * Bytes de um arquivo de texto (CSV, lista) → texto.
 *
 * Não usa o `TextDecoder`: no Hermes (Android e iPhone) não dá para contar com ele para
 * Windows-1252, e o CSV salvo pelo Excel em português vem assim. Com a decodificação aqui, web e
 * celular leem igual, e o teste compara a tabela com a do Node.
 */
export type TextEncodingName = 'utf-8' | 'utf-16le' | 'utf-16be' | 'windows-1252';

// Windows-1252 de 0x80 a 0x9F (o resto é igual ao Latin-1). Os 5 bytes sem caractere definido
// viram o próprio código, como faz o navegador.
const WINDOWS_1252_HIGH = [
  0x20ac, 0x0081, 0x201a, 0x0192, 0x201e, 0x2026, 0x2020, 0x2021, 0x02c6, 0x2030, 0x0160, 0x2039,
  0x0152, 0x008d, 0x017d, 0x008f, 0x0090, 0x2018, 0x2019, 0x201c, 0x201d, 0x2022, 0x2013, 0x2014,
  0x02dc, 0x2122, 0x0161, 0x203a, 0x0153, 0x009d, 0x017e, 0x0178,
];

/** Junta códigos em texto aos pedaços (um `fromCodePoint` com milhões de argumentos estoura). */
function fromCodePoints(codes: number[]): string {
  let text = '';
  for (let i = 0; i < codes.length; i += 8192) {
    text += String.fromCodePoint(...codes.slice(i, i + 8192));
  }
  return text;
}

/** UTF-8 estrito: devolve `null` se houver qualquer sequência inválida. */
export function decodeUtf8Strict(bytes: Uint8Array, start = 0): string | null {
  const codes: number[] = [];
  let i = start;
  while (i < bytes.length) {
    const b0 = bytes[i]!;
    if (b0 < 0x80) {
      codes.push(b0);
      i += 1;
      continue;
    }
    let length: number;
    let code: number;
    let min: number;
    if (b0 >= 0xc2 && b0 <= 0xdf) {
      length = 2;
      code = b0 & 0x1f;
      min = 0x80;
    } else if (b0 >= 0xe0 && b0 <= 0xef) {
      length = 3;
      code = b0 & 0x0f;
      min = 0x800;
    } else if (b0 >= 0xf0 && b0 <= 0xf4) {
      length = 4;
      code = b0 & 0x07;
      min = 0x10000;
    } else {
      return null;
    }
    if (i + length > bytes.length) return null;
    for (let k = 1; k < length; k++) {
      const next = bytes[i + k]!;
      if ((next & 0xc0) !== 0x80) return null;
      code = (code << 6) | (next & 0x3f);
    }
    // Forma longa demais, metade de par substituto ou além do Unicode.
    if (code < min || (code >= 0xd800 && code <= 0xdfff) || code > 0x10ffff) return null;
    codes.push(code);
    i += length;
  }
  return fromCodePoints(codes);
}

export function decodeWindows1252(bytes: Uint8Array): string {
  const codes: number[] = new Array<number>(bytes.length);
  for (let i = 0; i < bytes.length; i++) {
    const b = bytes[i]!;
    codes[i] = b >= 0x80 && b <= 0x9f ? WINDOWS_1252_HIGH[b - 0x80]! : b;
  }
  return fromCodePoints(codes);
}

function decodeUtf16(bytes: Uint8Array, littleEndian: boolean): string {
  let text = '';
  const units: number[] = [];
  for (let i = 2; i + 1 < bytes.length; i += 2) {
    units.push(littleEndian ? bytes[i]! | (bytes[i + 1]! << 8) : (bytes[i]! << 8) | bytes[i + 1]!);
    if (units.length === 8192) {
      text += String.fromCharCode(...units);
      units.length = 0;
    }
  }
  return text + String.fromCharCode(...units);
}

/**
 * Pela marca no começo (BOM) quando houver; senão UTF-8 se for UTF-8 válido; senão Windows-1252.
 * Um arquivo Windows-1252 com acento quase nunca é UTF-8 válido (é por isso que dá para adivinhar).
 */
export function decodeText(bytes: Uint8Array): { text: string; encoding: TextEncodingName } {
  if (bytes[0] === 0xef && bytes[1] === 0xbb && bytes[2] === 0xbf) {
    return {
      text: decodeUtf8Strict(bytes, 3) ?? decodeWindows1252(bytes.subarray(3)),
      encoding: 'utf-8',
    };
  }
  if (bytes[0] === 0xff && bytes[1] === 0xfe) {
    return { text: decodeUtf16(bytes, true), encoding: 'utf-16le' };
  }
  if (bytes[0] === 0xfe && bytes[1] === 0xff) {
    return { text: decodeUtf16(bytes, false), encoding: 'utf-16be' };
  }
  const utf8 = decodeUtf8Strict(bytes);
  if (utf8 !== null) return { text: utf8, encoding: 'utf-8' };
  return { text: decodeWindows1252(bytes), encoding: 'windows-1252' };
}
