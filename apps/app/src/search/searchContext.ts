import { createContext, useContext, type ComponentRef } from 'react';
import type { TextInput } from 'react-native';
import type { ClassGroup } from '../classGroups/api';
import type { StudentListItem } from '../students/api';

// O contexto da busca, sem nada que leia o banco: o FrameHeader usa em qualquer lugar (catálogo,
// testes de componente) sem carregar o cliente do Supabase. Os dados vêm do SearchProvider.

export type InputInstance = ComponentRef<typeof TextInput>;

export type SearchData =
  | { status: 'idle' }
  | { status: 'loading' }
  | { status: 'error'; message: string }
  | { status: 'ready'; students: StudentListItem[]; classGroups: ClassGroup[] };

interface SearchContextValue {
  data: SearchData;
  /** Lê alunos e turmas de novo (a cada vez que a busca abre: a lista muda com o uso). */
  load: () => void;
  /** Resultados abertos sob o campo do topo (o topo sobe por cima dos cartões enquanto isso). */
  resultsOpen: boolean;
  setResultsOpen: (open: boolean) => void;
  /** O campo do topo visível se registra para o Ctrl K achar ele. */
  registerInput: (input: InputInstance) => () => void;
}

/** Fora da área logada (catálogo, testes de componente): campo sem dados e sem atalho. */
const INERT: SearchContextValue = {
  data: { status: 'idle' },
  load: () => undefined,
  resultsOpen: false,
  setResultsOpen: () => undefined,
  registerInput: () => () => undefined,
};

export const SearchContext = createContext<SearchContextValue>(INERT);

export function useSearch(): SearchContextValue {
  return useContext(SearchContext);
}

/** Ctrl K (ou Cmd K no Mac). */
export function isSearchShortcut(event: {
  key: string;
  ctrlKey: boolean;
  metaKey: boolean;
}): boolean {
  return (event.ctrlKey || event.metaKey) && event.key.toLowerCase() === 'k';
}
