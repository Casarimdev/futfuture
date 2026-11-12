import { usePathname, useRouter } from 'expo-router';
import type { ReactNode } from 'react';
import { StyleSheet, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { TabBar } from '../components';
import { OverlayHost } from '../components/Overlay';
import { useTheme } from '../theme';
import { FrameContext } from './FrameContext';
import { usePermissions } from '../auth/usePermissions';
import { activeHref, bottomNavItemsFor, isRootPath } from './navItems';
import { Sidebar } from './Sidebar';
import { useLayoutMode } from './useLayoutMode';

/**
 * Moldura das telas da escola. Web larga: menu lateral fixo à esquerda. Celular e janela
 * estreita: barra de navegação inferior, só nas telas raiz (Início, Chamada, Turmas, Alunos);
 * nas internas, o topo tem o voltar e a ação principal fica fixa no rodapé.
 */
export function AppFrame({
  children,
  bottomNav: forcedBottomNav,
}: {
  children: ReactNode;
  /** Força a barra inferior (só a tela /dev/telas, que não é uma tela raiz). */
  bottomNav?: boolean;
}) {
  const theme = useTheme();
  const mode = useLayoutMode();
  const pathname = usePathname();
  const router = useRouter();
  const bottomItems = bottomNavItemsFor(usePermissions());

  // Balões e painéis renderizam na camada de sobreposição, acima do menu, do topo e da barra.
  if (mode === 'wide') {
    return (
      <OverlayHost>
        <View style={[styles.row, { backgroundColor: theme.colors.surface }]}>
          <Sidebar />
          <View style={styles.fill}>{children}</View>
        </View>
      </OverlayHost>
    );
  }

  const bottomNav = forcedBottomNav ?? isRootPath(pathname);
  return (
    <FrameContext.Provider value={{ bottomNav }}>
      <OverlayHost>
        <View style={[styles.fill, { backgroundColor: theme.colors.surface }]}>
          <View style={styles.fill}>{children}</View>
          {bottomNav ? (
            <SafeAreaView
              edges={['bottom']}
              testID="bottom-nav"
              style={{ backgroundColor: theme.colors.surfaceRaised }}
            >
              <TabBar
                items={bottomItems.map(({ href, label, Icon }) => ({
                  key: href,
                  label,
                  Icon,
                }))}
                activeKey={activeHref(pathname) ?? ''}
                onChange={(href) => {
                  const item = bottomItems.find((candidate) => candidate.href === href);
                  if (item) router.navigate(item.href);
                }}
              />
            </SafeAreaView>
          ) : null}
        </View>
      </OverlayHost>
    </FrameContext.Provider>
  );
}

const styles = StyleSheet.create({
  fill: { flex: 1 },
  row: { flex: 1, flexDirection: 'row' },
});
