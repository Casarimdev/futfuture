import {
  createContext,
  Fragment,
  useCallback,
  useContext,
  useEffect,
  useId,
  useLayoutEffect,
  useRef,
  useState,
  type ComponentRef,
  type ReactNode,
} from 'react';
import { Platform, StyleSheet, View } from 'react-native';

// Camada de sobreposição: balões (busca, avisos, cartão da escola) e painéis em tela cheia
// renderizam aqui, acima de toda a tela, e não dentro do topo ou do cartão que os abriu (lá
// ficariam por baixo do que vem depois). O host fica no AppFrame; fora dele (catálogo de
// componentes), o Popover usa o Modal.

type SetLayer = (id: string, node: ReactNode | null) => void;

/** Onde a camada está na janela e o tamanho dela: os balões se posicionam dentro dela. */
export interface OverlayFrame {
  x: number;
  y: number;
  width: number;
  height: number;
}

const OverlayFrameContext = createContext<OverlayFrame | null>(null);

/** A posição e o tamanho da camada (`null` fora do AppFrame: aí vale a janela). */
export function useOverlayFrame(): OverlayFrame | null {
  return useContext(OverlayFrameContext);
}

// Só o "set" vai no contexto (estável): quem abre um balão não re-renderiza quando a camada muda.
const OverlayContext = createContext<SetLayer | null>(null);

/** Soma ou tira uma janela modal aberta (estável, como o "set" das camadas). */
type ChangeModals = (delta: 1 | -1) => void;
const ModalContext = createContext<ChangeModals | null>(null);

export function OverlayHost({ children }: { children: ReactNode }) {
  const [layers, setLayers] = useState<readonly (readonly [string, ReactNode])[]>([]);
  const [frame, setFrame] = useState<OverlayFrame | null>(null);
  // Janelas modais abertas (Dialog): enquanto houver uma, o resto do app fica fora de alcance.
  const [modals, setModals] = useState(0);
  const changeModals = useCallback<ChangeModals>((delta) => setModals((n) => n + delta), []);
  const root = useRef<ComponentRef<typeof View>>(null);

  const setLayer = useCallback<SetLayer>((id, node) => {
    setLayers((previous) => {
      const index = previous.findIndex(([key]) => key === id);
      if (node === null) return index === -1 ? previous : previous.filter(([key]) => key !== id);
      if (index === -1) return [...previous, [id, node]];
      const next = [...previous];
      next[index] = [id, node];
      return next;
    });
  }, []);

  const blocked = modals > 0;
  return (
    <OverlayContext.Provider value={setLayer}>
      <ModalContext.Provider value={changeModals}>
        <View
          ref={root}
          testID="overlay-content"
          // Web: `inert` tira o app do Tab, do clique e do leitor de tela (o foco não sai da janela).
          // Celular: o leitor de tela não lê o que está atrás da janela.
          {...(blocked && Platform.OS === 'web' ? ({ inert: true } as object) : null)}
          accessibilityElementsHidden={blocked}
          importantForAccessibility={blocked ? 'no-hide-descendants' : 'auto'}
          style={styles.fill}
          onLayout={() =>
            root.current?.measureInWindow((x, y, width, height) =>
              setFrame({ x, y, width, height }),
            )
          }
        >
          {children}
        </View>
        {layers.length > 0 ? (
          <OverlayFrameContext.Provider value={frame}>
            <View testID="overlay-host" pointerEvents="box-none" style={StyleSheet.absoluteFill}>
              {layers.map(([id, node]) => (
                <Fragment key={id}>{node}</Fragment>
              ))}
            </View>
          </OverlayFrameContext.Provider>
        ) : null}
      </ModalContext.Provider>
    </OverlayContext.Provider>
  );
}

/**
 * Marca uma janela modal aberta enquanto o componente estiver montado: o resto do app fica
 * `inert` (web). Fora do AppFrame não faz nada (lá o Modal já cuida).
 */
export function useOverlayModal(): void {
  const changeModals = useContext(ModalContext);
  useLayoutEffect(() => {
    if (!changeModals) return undefined;
    changeModals(1);
    return () => changeModals(-1);
  }, [changeModals]);
}

/** Há uma camada de sobreposição em volta (dentro do AppFrame)? */
export function useHasOverlayHost(): boolean {
  return useContext(OverlayContext) !== null;
}

/** Mostra `node` na camada de sobreposição enquanto não for `null`. */
export function useOverlayLayer(node: ReactNode | null): void {
  const setLayer = useContext(OverlayContext);
  const id = useId();
  useLayoutEffect(() => {
    setLayer?.(id, node);
  }, [setLayer, id, node]);
  useEffect(() => () => setLayer?.(id, null), [setLayer, id]);
}

const styles = StyleSheet.create({
  fill: { flex: 1 },
});
