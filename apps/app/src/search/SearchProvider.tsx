import { useRouter } from 'expo-router';
import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { Platform } from 'react-native';
import { useAuth } from '../auth/AuthProvider';
import { listClassGroups } from '../classGroups/api';
import { listStudents } from '../students/api';
import {
  isSearchShortcut,
  SearchContext,
  type InputInstance,
  type SearchData,
} from './searchContext';

/**
 * Busca geral "Buscar aluno ou turma": os dados (com o token do usuário; o coach não lê
 * responsáveis, então não acha por eles) e o atalho Ctrl K na web, que põe o foco no campo do
 * topo ou, sem campo na tela (janela estreita), abre a busca em tela cheia.
 */
export function SearchProvider({ children }: { children: ReactNode }) {
  const router = useRouter();
  const { school } = useAuth();
  const schoolId = school?.id;
  const [data, setData] = useState<SearchData>({ status: 'idle' });
  const [resultsOpen, setResultsOpen] = useState(false);
  // Pilha: a tela de cima registra por último; ao voltar, a de baixo volta a ser a da vez.
  const inputs = useRef<InputInstance[]>([]);

  const load = useCallback(() => {
    if (!schoolId) return;
    setData((previous) => (previous.status === 'ready' ? previous : { status: 'loading' }));
    void Promise.all([listStudents(schoolId), listClassGroups(schoolId)]).then(
      ([students, classGroups]) => {
        if (students.error !== null) setData({ status: 'error', message: students.error });
        else if (classGroups.error !== null)
          setData({ status: 'error', message: classGroups.error });
        else setData({ status: 'ready', students: students.data, classGroups: classGroups.data });
      },
    );
  }, [schoolId]);

  const registerInput = useCallback((input: InputInstance) => {
    inputs.current = [...inputs.current, input];
    return () => {
      inputs.current = inputs.current.filter((item) => item !== input);
    };
  }, []);

  useEffect(() => {
    if (Platform.OS !== 'web' || typeof document === 'undefined') return;
    function onKeyDown(event: KeyboardEvent) {
      if (!isSearchShortcut(event)) return;
      event.preventDefault();
      const input = inputs.current[inputs.current.length - 1];
      if (input) input.focus();
      else router.push('/busca');
    }
    document.addEventListener('keydown', onKeyDown);
    return () => document.removeEventListener('keydown', onKeyDown);
  }, [router]);

  const value = useMemo(
    () => ({ data, load, resultsOpen, setResultsOpen, registerInput }),
    [data, load, resultsOpen, registerInput],
  );
  return <SearchContext.Provider value={value}>{children}</SearchContext.Provider>;
}
