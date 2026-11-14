import { useEffect, useRef, type ComponentRef, type ReactNode } from 'react';
import { AccessibilityInfo, View } from 'react-native';
import { useTheme } from '../theme';
import { Button } from './Button';
import { Text } from './Text';

export interface ConfirmAction {
  /** Diz o que acontece ("Arquivar mesmo assim"). Nunca "OK". */
  label: string;
  onPress: () => void;
  loading?: boolean;
}

interface ConfirmCardProps {
  /** A pergunta, curta ("Arquivar a turma?"). */
  title: string;
  /** O que vai acontecer e o que dá para fazer. */
  message: string;
  /** Na ordem da tela; todas como botão secundário (o principal da tela continua sendo um só). */
  actions: readonly ConfirmAction[];
  /** Entre o texto e as ações (ex.: a lista das cobranças em aberto ao inativar). */
  children?: ReactNode;
}

/**
 * Confirmação dentro da tela, no lugar de um diálogo (o Alert do React Native não funciona na
 * web). Ao aparecer, o leitor de tela vai para o título e o texto é anunciado.
 */
export function ConfirmCard({ title, message, actions, children }: ConfirmCardProps) {
  const theme = useTheme();
  const titleRef = useRef<ComponentRef<typeof View>>(null);

  useEffect(() => {
    // Na web não existe: lá o aviso chega pela região viva (aria-live).
    if (titleRef.current && typeof AccessibilityInfo.sendAccessibilityEvent === 'function') {
      AccessibilityInfo.sendAccessibilityEvent(titleRef.current, 'focus');
    }
  }, []);

  return (
    <View
      accessibilityLiveRegion="polite"
      testID="confirm-card"
      style={{
        backgroundColor: theme.colors.surfaceRaised,
        borderRadius: theme.radius.lg,
        borderWidth: theme.line.border,
        borderColor: theme.colors.borderStrong,
        padding: theme.space[4],
        gap: theme.space[3],
      }}
    >
      <View ref={titleRef} accessible accessibilityRole="header">
        <Text variant="heading">{title}</Text>
      </View>
      <Text>{message}</Text>
      {children}
      {actions.map((action) => (
        <Button
          key={action.label}
          label={action.label}
          variant="secondary"
          loading={action.loading}
          onPress={action.onPress}
        />
      ))}
    </View>
  );
}
