import { DOMParser, type Document, type Element, type Node } from '@xmldom/xmldom';
import { decodeText } from './decode';
import { ImportFileError } from './errors';

const ELEMENT_NODE = 1;

/**
 * XML de dentro do .xlsx. Recusa DOCTYPE (entidades declaradas no arquivo, que poderiam
 * expandir sem fim) e qualquer erro de leitura vira "arquivo danificado".
 */
export function parseXml(bytes: Uint8Array): Document {
  const { text } = decodeText(bytes);
  if (/<!DOCTYPE/i.test(text)) throw new ImportFileError('file_corrupt');
  try {
    return new DOMParser({
      onError: (level) => {
        if (level !== 'warning') throw new ImportFileError('file_corrupt');
      },
    }).parseFromString(text, 'text/xml');
  } catch {
    throw new ImportFileError('file_corrupt');
  }
}

function isElement(node: Node): node is Element {
  return node.nodeType === ELEMENT_NODE;
}

/**
 * Filhos diretos com esse nome local. Pelo nome local, sem olhar o prefixo nem o namespace: o
 * Excel escreve `<c>`, outros geradores `<x:c>`, e o OOXML "strict" usa outro namespace.
 */
export function children(parent: Element | Document, localName: string): Element[] {
  const found: Element[] = [];
  const nodes = parent.childNodes;
  for (let i = 0; i < nodes.length; i++) {
    const node = nodes.item(i);
    if (node && isElement(node) && node.localName === localName) found.push(node);
  }
  return found;
}

export function child(parent: Element | Document, localName: string): Element | null {
  return children(parent, localName)[0] ?? null;
}

/** Primeiro descendente com esse nome local, em profundidade. */
export function descendant(parent: Element | Document, localName: string): Element | null {
  const nodes = parent.childNodes;
  for (let i = 0; i < nodes.length; i++) {
    const node = nodes.item(i);
    if (!node || !isElement(node)) continue;
    if (node.localName === localName) return node;
    const deeper = descendant(node, localName);
    if (deeper) return deeper;
  }
  return null;
}

/** Atributo pelo nome local (ex.: `r:id` → `id`), em qualquer namespace. */
export function attribute(element: Element, localName: string): string | null {
  const direct = element.getAttribute(localName);
  if (direct !== null) return direct;
  const attributes = element.attributes;
  for (let i = 0; i < attributes.length; i++) {
    const attr = attributes.item(i);
    if (attr && attr.localName === localName) return attr.value;
  }
  return null;
}

export function textOf(element: Element | null): string {
  return element?.textContent ?? '';
}
