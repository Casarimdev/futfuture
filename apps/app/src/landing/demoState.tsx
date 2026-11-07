import { createContext, useContext, useMemo, useState, type ReactNode } from 'react';
import { DEMO_SCHOOL } from './content';

interface DemoState {
  /** Cor de clube escolhida na página dos pais (vale para todas as telas da escola fictícia). */
  clubColor: string;
  setClubColor: (color: string) => void;
}

const DemoStateContext = createContext<DemoState>({
  clubColor: DEMO_SCHOOL.color,
  setClubColor: () => undefined,
});

/**
 * O que o visitante escolhe numa parte da landing vale nas outras (a página "lembra"): hoje, a
 * cor de clube da página dos pais aparece também na aba "Pais".
 */
export function DemoStateProvider({ children }: { children: ReactNode }) {
  const [clubColor, setClubColor] = useState<string>(DEMO_SCHOOL.color);
  const value = useMemo(() => ({ clubColor, setClubColor }), [clubColor]);
  return <DemoStateContext.Provider value={value}>{children}</DemoStateContext.Provider>;
}

export function useDemoState(): DemoState {
  return useContext(DemoStateContext);
}
