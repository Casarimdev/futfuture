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
import { StyleSheet, View } from 'react-native';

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

export function OverlayHost({ children }: { children: ReactNode }) {
  const [layers, setLayers] = useState<readonly (readonly [string, ReactNode])[]>([]);
  const [frame, setFrame] = useState<OverlayFrame | null>(null);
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

  return (
    <OverlayContext.Provider value={setLayer}>
      <View
        ref={root}
        style={styles.fill}
        onLayout={() =>
          root.current?.measureInWindow((x, y, width, height) => setFrame({ x, y, width, height }))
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
    </OverlayContext.Provider>
  );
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
