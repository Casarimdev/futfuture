import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
  type ReactNode,
} from 'react';
import { countSchoolActiveStudents } from '../students/api';

interface StudentCountState {
  /** Alunos ativos da escola; `null` enquanto lê ou se a leitura falhou. */
  count: number | null;
  /** Lê de novo. Chame depois de criar, inativar, reativar ou importar alunos. */
  refreshStudentCount: () => void;
}

const StudentCountContext = createContext<StudentCountState>({
  count: null,
  refreshStudentCount: () => undefined,
});

/**
 * Número de alunos do cartão da escola (menu lateral). Lido uma vez ao entrar e de novo só quando
 * uma tela muda os alunos, não a cada navegação.
 */
export function StudentCountProvider({
  schoolId,
  children,
}: {
  schoolId: string | null;
  children: ReactNode;
}) {
  const [count, setCount] = useState<number | null>(null);
  const [version, setVersion] = useState(0);

  useEffect(() => {
    if (!schoolId) return;
    let active = true;
    void countSchoolActiveStudents(schoolId).then((result) => {
      // Falhou (sem internet): o cartão só não mostra o número.
      if (active) setCount(result.data);
    });
    return () => {
      active = false;
    };
  }, [schoolId, version]);

  const refreshStudentCount = useCallback(() => setVersion((v) => v + 1), []);
  const value = useMemo(() => ({ count, refreshStudentCount }), [count, refreshStudentCount]);
  return <StudentCountContext.Provider value={value}>{children}</StudentCountContext.Provider>;
}

export function useStudentCount(): StudentCountState {
  return useContext(StudentCountContext);
}
