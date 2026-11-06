import { createContext, useContext } from 'react';

interface FrameState {
  /** A barra inferior está embaixo da tela (ela cuida da área segura de baixo). */
  bottomNav: boolean;
}

/** Separado do AppFrame para os componentes-base lerem sem puxar o menu (e o Supabase). */
export const FrameContext = createContext<FrameState>({ bottomNav: false });

export function useFrame(): FrameState {
  return useContext(FrameContext);
}
