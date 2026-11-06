import { searchSchool } from '@futfuture/shared';
import { useFocusEffect } from 'expo-router';
import { useCallback, useState } from 'react';
import { Card, FrameHeader, Screen, Text, TextField } from '../../components';
import { SEARCH_PLACEHOLDER } from '../../components/SearchField';
import { SearchResults, useOpenResult } from '../../search/SearchResults';
import { useSearch } from '../../search/searchContext';

/** Busca em tela cheia (celular e janela estreita): aberta pelo campo do topo do início. */
export default function SearchScreen() {
  const { data, load } = useSearch();
  const openResult = useOpenResult();
  const [query, setQuery] = useState('');

  // Lê alunos e turmas de novo sempre que a tela aparece.
  useFocusEffect(
    useCallback(() => {
      load();
    }, [load]),
  );

  const results =
    data.status === 'ready'
      ? searchSchool(query, { students: data.students, classGroups: data.classGroups })
      : [];

  return (
    <Screen top={<FrameHeader title="Buscar" fallbackHref="/inicio" />}>
      <TextField
        label={SEARCH_PLACEHOLDER}
        value={query}
        onChangeText={setQuery}
        autoFocus
        autoCapitalize="none"
        autoCorrect={false}
        returnKeyType="search"
      />
      {query.trim() === '' ? (
        <Text color="inkMuted">Digite o nome de um aluno ou de uma turma.</Text>
      ) : (
        <Card>
          <SearchResults query={query} data={data} results={results} onSelect={openResult} />
        </Card>
      )}
    </Screen>
  );
}
