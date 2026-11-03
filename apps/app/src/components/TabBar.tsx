import type { LucideIcon } from 'lucide-react-native';
import { Pressable, StyleSheet, View } from 'react-native';
import { useTheme } from '../theme';
import { Text } from './Text';

export interface TabBarItem {
  key: string;
  label: string;
  Icon: LucideIcon;
}

interface TabBarProps {
  /** No máximo 5 itens. */
  items: TabBarItem[];
  activeKey: string;
  onChange: (key: string) => void;
}

export const TAB_BAR_MAX_ITEMS = 5;

/** Barra de navegação: ícone + rótulo `micro`, item ativo em `brand` com peso 700. */
export function TabBar({ items, activeKey, onChange }: TabBarProps) {
  const theme = useTheme();
  if (items.length > TAB_BAR_MAX_ITEMS) {
    throw new Error(`TabBar aceita no máximo ${TAB_BAR_MAX_ITEMS} itens; recebeu ${items.length}.`);
  }
  return (
    <View
      accessibilityRole="tablist"
      style={[
        styles.bar,
        {
          backgroundColor: theme.colors.surfaceRaised,
          borderTopWidth: theme.line.border,
          borderTopColor: theme.colors.border,
          paddingVertical: theme.space[1],
        },
      ]}
    >
      {items.map(({ key, label, Icon }) => {
        const active = key === activeKey;
        const color = active ? 'brand' : 'inkMuted';
        return (
          <Pressable
            key={key}
            accessibilityRole="tab"
            accessibilityLabel={label}
            accessibilityState={{ selected: active }}
            onPress={() => onChange(key)}
            style={[styles.item, { minHeight: theme.size.touch, gap: theme.space[1] }]}
          >
            <Icon
              color={theme.colors[color]}
              size={theme.size.icon}
              strokeWidth={theme.line.icon}
            />
            <Text variant="micro" color={color} bold={active}>
              {label}
            </Text>
          </Pressable>
        );
      })}
    </View>
  );
}

const styles = StyleSheet.create({
  bar: { flexDirection: 'row' },
  item: { flex: 1, alignItems: 'center', justifyContent: 'center' },
});
