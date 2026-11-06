import { noSearchResultsMessage, type SearchResult } from '@futfuture/shared';
import { useRouter } from 'expo-router';
import { useState } from 'react';
import { ActivityIndicator, Pressable, StyleSheet, View } from 'react-native';
import { FormMessage } from '../auth/FormMessage';
import { Avatar, Text } from '../components';
import { useTheme, webTransition } from '../theme';
import type { SearchData } from './searchContext';

/** Abre a tela do resultado (aluno ou turma). */
export function useOpenResult() {
  const router = useRouter();
  return (result: SearchResult) => {
    if (result.kind === 'student') {
      router.push({ pathname: '/alunos/[id]', params: { id: result.id } });
    } else {
      router.push({ pathname: '/turmas/[id]', params: { id: result.id } });
    }
  };
}

interface SearchResultsProps {
  query: string;
  data: SearchData;
  results: readonly SearchResult[];
  /** Linha escolhida pelas setas do teclado. */
  activeIndex?: number;
  onSelect: (result: SearchResult) => void;
}

/** Lista de resultados: selo (iniciais ou "T"), nome, detalhe e o tipo. */
export function SearchResults({
  query,
  data,
  results,
  activeIndex = -1,
  onSelect,
}: SearchResultsProps) {
  const theme = useTheme();
  if (data.status === 'loading' || data.status === 'idle') {
    return <ActivityIndicator color={theme.colors.brand} accessibilityLabel="Carregando a busca" />;
  }
  if (data.status === 'error') return <FormMessage message={data.message} tone="error" />;
  if (results.length === 0) {
    return (
      <Text color="inkMuted" accessibilityRole="alert">
        {noSearchResultsMessage(query)}
      </Text>
    );
  }
  return (
    <View testID="search-results">
      {results.map((result, index) => (
        <ResultRow
          key={`${result.kind}-${result.id}`}
          result={result}
          active={index === activeIndex}
          onPress={() => onSelect(result)}
        />
      ))}
    </View>
  );
}

function ResultRow({
  result,
  active,
  onPress,
}: {
  result: SearchResult;
  active: boolean;
  onPress: () => void;
}) {
  const theme = useTheme();
  const [hovered, setHovered] = useState(false);
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={`${result.name}, ${result.type}${result.detail ? `, ${result.detail}` : ''}`}
      accessibilityState={{ selected: active }}
      onPress={onPress}
      onHoverIn={() => setHovered(true)}
      onHoverOut={() => setHovered(false)}
      testID={`search-result-${result.kind}-${result.id}`}
      style={({ pressed }) => [
        styles.row,
        {
          minHeight: theme.size.touch,
          gap: theme.space[3],
          paddingVertical: theme.space[2],
          paddingHorizontal: theme.space[2],
          borderRadius: theme.radius.md,
        },
        webTransition('background-color', theme.motion.rowHover),
        (active || hovered || pressed) && { backgroundColor: theme.colors.surface },
      ]}
    >
      <Avatar name={result.badge} />
      <View style={styles.fill}>
        <Text variant="bodyStrong">{result.name}</Text>
        {result.detail ? (
          <Text variant="caption" color="inkMuted">
            {result.detail}
          </Text>
        ) : null}
      </View>
      <Text variant="micro" color="inkMuted">
        {result.type}
      </Text>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: 'row', alignItems: 'center' },
  fill: { flex: 1 },
});
