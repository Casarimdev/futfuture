import { usePathname, useRouter } from 'expo-router';
import { LogOut, UserRound } from 'lucide-react-native';
import { useRef, useState, type ComponentRef } from 'react';
import { Pressable, ScrollView, StyleSheet, View } from 'react-native';
import { useAuth } from '../auth/AuthProvider';
import { usePermissions } from '../auth/usePermissions';
import { Avatar, Popover, Text } from '../components';
import { useFocusVisible, useTheme, webTransition, type Theme } from '../theme';
import { Logo } from './Logo';
import { activeHref, sidebarItemsFor, type NavItem } from './navItems';
import { useStudentCount } from './StudentCountProvider';

/** Menu lateral da web larga (`size-sidebar`, fundo `frame`). */
export function Sidebar() {
  const theme = useTheme();
  const pathname = usePathname();
  const current = activeHref(pathname);
  const items = sidebarItemsFor(usePermissions());
  return (
    <View
      testID="sidebar"
      style={{
        width: theme.size.sidebar,
        backgroundColor: theme.colors.frame,
        padding: theme.space[4],
      }}
    >
      <View style={{ paddingHorizontal: theme.space[2], paddingVertical: theme.space[4] }}>
        <Logo />
      </View>
      <ScrollView
        accessibilityRole="menu"
        accessibilityLabel="Menu"
        style={styles.fill}
        contentContainerStyle={{ gap: theme.space[1], paddingTop: theme.space[4] }}
      >
        {items.map((item) => (
          <SidebarItem key={item.label} item={item} active={item.href === current} />
        ))}
      </ScrollView>
      <SchoolCard />
    </View>
  );
}

function focusOnFrame(theme: Theme, visible: boolean) {
  return visible
    ? {
        outlineColor: theme.colors.frameAccent,
        outlineWidth: theme.line.focus,
        outlineStyle: 'solid' as const,
      }
    : null;
}

function SidebarItem({ item, active }: { item: NavItem; active: boolean }) {
  const theme = useTheme();
  const router = useRouter();
  const [hovered, setHovered] = useState(false);
  const { focusVisible, onFocus, onBlur } = useFocusVisible();
  const { label, Icon, href } = item;
  const color = active ? 'onBrand' : 'onFrameMuted';
  const rowStyle = [
    styles.row,
    {
      minHeight: theme.size.touch,
      paddingHorizontal: theme.space[3],
      gap: theme.space[3],
      borderRadius: theme.radius.md,
    },
  ];

  if (!href) {
    return (
      <View
        accessible
        accessibilityRole="menuitem"
        accessibilityLabel={`${label}, em breve`}
        accessibilityState={{ disabled: true }}
        style={rowStyle}
      >
        <Icon
          color={theme.colors.onFrameMuted}
          size={theme.size.icon}
          strokeWidth={theme.line.icon}
        />
        {/* "Em breve" embaixo do nome: ao lado, quebraria a linha nos nomes longos. */}
        <View style={styles.fill}>
          <Text color="onFrameMuted" numberOfLines={1}>
            {label}
          </Text>
          <Text variant="micro" color="frameAccent">
            Em breve
          </Text>
        </View>
      </View>
    );
  }

  return (
    <Pressable
      accessibilityRole="menuitem"
      accessibilityLabel={label}
      accessibilityState={{ selected: active }}
      aria-current={active ? 'page' : undefined}
      onPress={() => router.navigate(href)}
      onHoverIn={() => setHovered(true)}
      onHoverOut={() => setHovered(false)}
      onFocus={onFocus}
      onBlur={onBlur}
      style={[
        rowStyle,
        {
          backgroundColor: active
            ? theme.colors.brand
            : hovered
              ? theme.colors.frameRaised
              : 'transparent',
        },
        webTransition('background-color', theme.motion.rowHover),
        focusOnFrame(theme, focusVisible),
      ]}
    >
      <Icon color={theme.colors[color]} size={theme.size.icon} strokeWidth={theme.line.icon} />
      <Text color={active ? 'onBrand' : 'onFrame'} bold={active}>
        {label}
      </Text>
    </Pressable>
  );
}

/** Rodapé do menu: iniciais, nome, cidade e número de alunos. Tocar abre "Meus dados" e "Sair da conta". */
function SchoolCard() {
  const theme = useTheme();
  const router = useRouter();
  const { school, signOut } = useAuth();
  const { count } = useStudentCount();
  const anchorRef = useRef<ComponentRef<typeof View>>(null);
  const [open, setOpen] = useState(false);
  const { focusVisible, onFocus, onBlur } = useFocusVisible();
  if (!school) return null;

  const students = count === null ? null : count === 1 ? '1 aluno' : `${count} alunos`;
  const detail = [school.city, students].filter(Boolean).join(' · ');

  return (
    <View ref={anchorRef} collapsable={false}>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={detail ? `${school.name}, ${detail}` : school.name}
        accessibilityHint="Abre Meus dados e Sair da conta"
        accessibilityState={{ expanded: open }}
        onPress={() => setOpen(true)}
        onFocus={onFocus}
        onBlur={onBlur}
        testID="school-card"
        style={[
          styles.row,
          {
            padding: theme.space[3],
            gap: theme.space[3],
            borderRadius: theme.radius.md,
            backgroundColor: theme.colors.frameRaised,
          },
          focusOnFrame(theme, focusVisible),
        ]}
      >
        <Avatar name={school.name} tone="solid" />
        <View style={styles.fill}>
          <Text variant="label" color="onFrame" numberOfLines={1}>
            {school.name}
          </Text>
          {detail ? (
            <Text variant="caption" color="onFrameMuted" numberOfLines={1}>
              {detail}
            </Text>
          ) : null}
        </View>
      </Pressable>
      <Popover
        visible={open}
        onClose={() => setOpen(false)}
        anchorRef={anchorRef}
        placement="above-start"
        accessibilityLabel="Conta"
        testID="school-menu"
      >
        <Pressable
          accessibilityRole="button"
          accessibilityLabel="Meus dados"
          onPress={() => {
            setOpen(false);
            router.push('/meus-dados');
          }}
          style={[styles.row, { minHeight: theme.size.touch, gap: theme.space[3] }]}
        >
          <UserRound
            color={theme.colors.ink}
            size={theme.size.icon}
            strokeWidth={theme.line.icon}
          />
          <Text variant="bodyStrong">Meus dados</Text>
        </Pressable>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel="Sair da conta"
          onPress={() => {
            setOpen(false);
            void signOut();
          }}
          style={[styles.row, { minHeight: theme.size.touch, gap: theme.space[3] }]}
        >
          <LogOut color={theme.colors.ink} size={theme.size.icon} strokeWidth={theme.line.icon} />
          <Text variant="bodyStrong">Sair da conta</Text>
        </Pressable>
      </Popover>
    </View>
  );
}

const styles = StyleSheet.create({
  fill: { flex: 1 },
  row: { flexDirection: 'row', alignItems: 'center' },
});
