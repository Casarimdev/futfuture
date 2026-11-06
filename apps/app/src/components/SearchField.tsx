import { searchSchool, type SearchResult } from '@futfuture/shared';
import { useRouter } from 'expo-router';
import { Search } from 'lucide-react-native';
import { useEffect, useRef, useState, type ComponentRef } from 'react';
import { Pressable, StyleSheet, TextInput, View, type TextInputKeyPressEvent } from 'react-native';
import { SearchResults, useOpenResult } from '../search/SearchResults';
import { useSearch } from '../search/searchContext';
import { useTheme } from '../theme';
import { Text } from './Text';

export const SEARCH_PLACEHOLDER = 'Buscar aluno ou turma';

/** Tempo para o toque num resultado chegar antes de a lista fechar pela perda do foco. */
const BLUR_CLOSE_DELAY = 200;

interface SearchFieldProps {
  /** Mostra o atalho "Ctrl K" (web com teclado). */
  shortcutHint?: boolean;
  /**
   * `inline` (web larga): campo de verdade, com os resultados embaixo. `launcher` (celular):
   * parece o campo, mas um toque abre a busca em tela cheia.
   */
  mode?: 'inline' | 'launcher';
}

/** Campo de busca do topo escuro (docs/design-direcao-a.md, Busca). */
export function SearchField({ shortcutHint = false, mode = 'inline' }: SearchFieldProps) {
  return mode === 'launcher' ? <SearchLauncher /> : <InlineSearch shortcutHint={shortcutHint} />;
}

function useFieldStyle(focused: boolean) {
  const theme = useTheme();
  return [
    styles.field,
    {
      minHeight: theme.size.touch,
      maxWidth: theme.size.contentMax,
      paddingHorizontal: theme.space[3],
      gap: theme.space[2],
      borderRadius: theme.radius.md,
      borderWidth: theme.line.border,
      borderColor: theme.colors.frameLine,
    },
    // Campo de texto: o anel aparece também no clique (como o :focus-visible do navegador).
    focused && {
      outlineColor: theme.colors.frameAccent,
      outlineWidth: theme.line.focus,
      outlineStyle: 'solid' as const,
      outlineOffset: theme.line.focus,
    },
  ];
}

function SearchIcon() {
  const theme = useTheme();
  return (
    <Search
      color={theme.colors.onFrameMuted}
      size={theme.size.icon}
      strokeWidth={theme.line.icon}
    />
  );
}

/** Celular: um toque abre `/busca` em tela cheia. */
function SearchLauncher() {
  const router = useRouter();
  const theme = useTheme();
  const fieldStyle = useFieldStyle(false);
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={SEARCH_PLACEHOLDER}
      onPress={() => router.push('/busca')}
      testID="search-field"
      style={fieldStyle}
    >
      <SearchIcon />
      <Text
        color="onFrameMuted"
        style={{ minHeight: theme.size.touch, lineHeight: theme.size.touch }}
      >
        {SEARCH_PLACEHOLDER}
      </Text>
    </Pressable>
  );
}

/** Web larga: digita no topo e os resultados aparecem embaixo; setas, Enter e Esc. */
function InlineSearch({ shortcutHint }: { shortcutHint: boolean }) {
  const theme = useTheme();
  const { data, load, setResultsOpen, registerInput } = useSearch();
  const openResult = useOpenResult();
  const input = useRef<ComponentRef<typeof TextInput>>(null);
  const closeTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const [focused, setFocused] = useState(false);
  const [query, setQuery] = useState('');
  const [active, setActive] = useState(0);
  const fieldStyle = useFieldStyle(focused);

  useEffect(() => {
    const current = input.current;
    return current ? registerInput(current) : undefined;
  }, [registerInput]);

  useEffect(
    () => () => {
      if (closeTimer.current) clearTimeout(closeTimer.current);
      setResultsOpen(false);
    },
    [setResultsOpen],
  );

  const results =
    data.status === 'ready'
      ? searchSchool(query, { students: data.students, classGroups: data.classGroups })
      : [];
  const showResults = focused && query.trim() !== '';

  /** Guarda o estado e avisa o topo (que sobe por cima dos cartões com a lista aberta). */
  function update(next: { focused?: boolean; query?: string }) {
    const nextFocused = next.focused ?? focused;
    const nextQuery = next.query ?? query;
    if (next.focused !== undefined) setFocused(next.focused);
    if (next.query !== undefined) setQuery(next.query);
    setResultsOpen(nextFocused && nextQuery.trim() !== '');
  }

  function select(result: SearchResult) {
    update({ query: '' });
    setActive(0);
    input.current?.blur();
    openResult(result);
  }

  function onKeyPress(event: TextInputKeyPressEvent) {
    const { key } = event.nativeEvent;
    if (key === 'ArrowDown' && results.length > 0) {
      event.preventDefault();
      setActive((index) => (index + 1) % results.length);
    } else if (key === 'ArrowUp' && results.length > 0) {
      event.preventDefault();
      setActive((index) => (index - 1 + results.length) % results.length);
    } else if (key === 'Escape') {
      update({ query: '' });
      input.current?.blur();
    }
  }

  return (
    <View style={styles.anchor}>
      <View testID="search-field" style={fieldStyle}>
        <SearchIcon />
        <TextInput
          ref={input}
          accessibilityLabel={SEARCH_PLACEHOLDER}
          placeholder={SEARCH_PLACEHOLDER}
          placeholderTextColor={theme.colors.onFrameMuted}
          value={query}
          onChangeText={(text) => {
            update({ query: text });
            setActive(0);
          }}
          onFocus={() => {
            if (closeTimer.current) clearTimeout(closeTimer.current);
            update({ focused: true });
            load();
          }}
          onBlur={() => {
            closeTimer.current = setTimeout(() => update({ focused: false }), BLUR_CLOSE_DELAY);
          }}
          onKeyPress={onKeyPress}
          onSubmitEditing={() => {
            const chosen = results[active];
            if (chosen) select(chosen);
          }}
          autoCapitalize="none"
          autoCorrect={false}
          returnKeyType="search"
          style={[
            theme.typography.body.style,
            styles.input,
            // O anel fica no campo inteiro (acima), não só na área do texto.
            { color: theme.colors.onFrame, minHeight: theme.size.touch, outlineWidth: 0 },
          ]}
        />
        {shortcutHint ? (
          <View
            importantForAccessibility="no-hide-descendants"
            accessibilityElementsHidden
            style={{
              paddingHorizontal: theme.space[2],
              borderRadius: theme.radius.sm,
              borderWidth: theme.line.border,
              borderColor: theme.colors.frameLine,
            }}
          >
            <Text variant="micro" color="onFrameMuted">
              Ctrl K
            </Text>
          </View>
        ) : null}
      </View>
      {showResults ? (
        <View
          testID="search-popover"
          accessibilityLabel="Resultados da busca"
          style={[
            styles.popover,
            {
              marginTop: theme.space[2],
              maxWidth: theme.size.contentMax,
              padding: theme.space[2],
              borderRadius: theme.radius.lg,
              backgroundColor: theme.colors.surfaceRaised,
              boxShadow: theme.shadow.popover,
            },
          ]}
        >
          <SearchResults
            query={query}
            data={data}
            results={results}
            activeIndex={active}
            onSelect={select}
          />
        </View>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  anchor: { alignSelf: 'stretch' },
  field: { flexDirection: 'row', alignItems: 'center', alignSelf: 'stretch' },
  input: { flex: 1 },
  popover: { position: 'absolute', top: '100%', left: 0, right: 0 },
});
