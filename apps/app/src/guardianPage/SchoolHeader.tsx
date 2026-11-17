import { useState } from 'react';
import { Image, StyleSheet, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Avatar, Text } from '../components';
import { useTheme } from '../theme';

interface SchoolHeaderProps {
  name: string;
  /** Endereço assinado do escudo; sem escudo (ou se não carregar), as iniciais. */
  logoUrl: string | null;
  /** Prévia nas Configurações: sem a área segura de cima e sem ser o título da tela. */
  preview?: boolean;
}

/**
 * Cabeçalho da página do responsável na cor da escola (`school`, do `SchoolThemeProvider`), com
 * o escudo e o nome. Cor clara (ex.: amarelo): borda embaixo em `border-strong`, para o topo
 * não sumir no fundo branco.
 */
export function SchoolHeader({ name, logoUrl, preview = false }: SchoolHeaderProps) {
  const theme = useTheme();
  const row = (
    <View
      style={[
        styles.row,
        {
          width: '100%',
          maxWidth: theme.size.contentMax,
          alignSelf: 'center',
          paddingHorizontal: theme.space[4],
          paddingVertical: theme.space[6],
          gap: theme.space[3],
        },
      ]}
    >
      <SchoolBadge name={name} logoUrl={logoUrl} />
      <Text
        variant="title"
        color="onSchool"
        accessibilityRole={preview ? undefined : 'header'}
        style={styles.shrink}
      >
        {name}
      </Text>
    </View>
  );
  return (
    <View
      testID="school-header"
      style={[
        { backgroundColor: theme.colors.school },
        theme.schoolOutline && {
          borderBottomWidth: theme.line.border,
          borderColor: theme.colors.borderStrong,
        },
        preview && { borderRadius: theme.radius.lg, overflow: 'hidden' },
        preview && theme.schoolOutline && { borderWidth: theme.line.border },
      ]}
    >
      {preview ? row : <SafeAreaView edges={['top']}>{row}</SafeAreaView>}
    </View>
  );
}

/**
 * O escudo (decorativo: o nome ao lado já é lido) num quadro de `size-touch` sobre
 * `surface-raised`, para PNG transparente e escudo escuro aparecerem em qualquer cor. Sem
 * escudo ou com erro ao carregar: as iniciais, com o contorno em `on-school`.
 */
function SchoolBadge({ name, logoUrl }: { name: string; logoUrl: string | null }) {
  const theme = useTheme();
  // Guarda o endereço que falhou: um endereço novo (escudo trocado) tenta de novo.
  const [failedUrl, setFailedUrl] = useState<string | null>(null);
  if (logoUrl && failedUrl !== logoUrl) {
    return (
      <View
        importantForAccessibility="no-hide-descendants"
        accessibilityElementsHidden
        aria-hidden
        style={{
          width: theme.size.touch,
          height: theme.size.touch,
          borderRadius: theme.radius.sm,
          backgroundColor: theme.colors.surfaceRaised,
          padding: theme.space[1],
        }}
      >
        <Image
          testID="school-logo"
          source={{ uri: logoUrl }}
          resizeMode="contain"
          onError={() => setFailedUrl(logoUrl)}
          style={styles.fill}
        />
      </View>
    );
  }
  return (
    <View
      testID="school-initials"
      style={{
        borderRadius: theme.radius.pill,
        borderWidth: theme.line.focus,
        borderColor: theme.colors.onSchool,
      }}
    >
      <Avatar name={name} tone="solid" />
    </View>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: 'row', alignItems: 'center' },
  shrink: { flexShrink: 1 },
  fill: { flex: 1 },
});
