import { Unzip, UnzipInflate } from 'fflate';
import { ImportFileError, XLSX_MAX_ENTRY_BYTES, type ImportFileErrorCode } from './errors';

/** Quanto ainda pode ser descompactado, somando todas as extrações do mesmo arquivo. */
export interface UnzipBudget {
  remaining: number;
}

// Pedaço do arquivo compactado entregue por vez. O deflate expande no máximo ~1000×, então cada
// pedaço vira no máximo ~8 MB antes de o contador conferir.
const PUSH_BYTES = 8 * 1024;

function concat(chunks: Uint8Array[], size: number): Uint8Array {
  const out = new Uint8Array(size);
  let offset = 0;
  for (const chunk of chunks) {
    out.set(chunk, offset);
    offset += chunk.length;
  }
  return out;
}

/**
 * Descompacta só os arquivos pedidos de dentro do zip (nomes sem diferença de maiúsculas, como
 * manda o formato do Office). O tamanho é contado enquanto descompacta, sem confiar no tamanho
 * que o zip declara: passou do limite, para na hora.
 */
export function extractEntries(
  bytes: Uint8Array,
  names: readonly string[],
  budget: UnzipBudget,
  maxEntryBytes = XLSX_MAX_ENTRY_BYTES,
): Map<string, Uint8Array> {
  const wanted = new Set(names.map((name) => name.toLowerCase()));
  const out = new Map<string, Uint8Array>();
  // "as": o TypeScript não vê as atribuições dentro dos callbacks.
  let failure = null as ImportFileErrorCode | null;

  const unzip = new Unzip((file) => {
    const key = file.name.toLowerCase();
    if (!wanted.has(key) || out.has(key) || failure) return;
    const chunks: Uint8Array[] = [];
    let size = 0;
    file.ondata = (error, chunk, final) => {
      if (failure) return;
      if (error) {
        failure = 'file_corrupt';
        return;
      }
      size += chunk.length;
      budget.remaining -= chunk.length;
      if (size > maxEntryBytes || budget.remaining < 0) {
        failure = 'uncompressed_too_large';
        file.terminate();
        return;
      }
      chunks.push(chunk);
      if (final) out.set(key, concat(chunks, size));
    };
    try {
      file.start();
    } catch {
      // Compressão que o fflate não lê (nenhum Excel, Sheets ou LibreOffice usa).
      failure = 'file_corrupt';
    }
  });
  unzip.register(UnzipInflate);

  try {
    for (let offset = 0; offset < bytes.length && !failure; offset += PUSH_BYTES) {
      const end = Math.min(offset + PUSH_BYTES, bytes.length);
      unzip.push(bytes.subarray(offset, end), end === bytes.length);
    }
  } catch {
    failure ??= 'file_corrupt';
  }
  if (failure) throw new ImportFileError(failure);
  return out;
}
