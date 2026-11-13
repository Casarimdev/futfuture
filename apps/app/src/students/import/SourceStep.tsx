import { TEMPLATE_COLUMNS, TEMPLATE_EXAMPLES, TEMPLATE_REQUIRED_COLUMNS } from '@futfuture/shared';
import { useState } from 'react';
import { ActivityIndicator, View } from 'react-native';
import { Button, Card, ListRow, Text, TextField } from '../../components';
import { FormMessage } from '../../auth/FormMessage';
import { useTheme } from '../../theme';
import { downloadTemplate } from './downloadTemplate';

interface SourceStepProps {
  reading: boolean;
  message: string | null;
  onPickFile: () => void;
  onPaste: (text: string) => void;
  /** Para quem vê o financeiro: atalho para importar só os valores de mensalidade. */
  onImportTuition?: () => void;
}

/** Primeiro passo: escolher a planilha, colar a lista ou baixar o modelo. */
export function SourceStep({
  reading,
  message,
  onPickFile,
  onPaste,
  onImportTuition,
}: SourceStepProps) {
  const theme = useTheme();
  const [pasting, setPasting] = useState(false);
  const [text, setText] = useState('');
  const [templateMessage, setTemplateMessage] = useState<string | null>(null);
  const [downloading, setDownloading] = useState(false);

  if (reading) {
    return (
      <View style={{ gap: theme.space[3], alignItems: 'center' }}>
        <ActivityIndicator color={theme.colors.brand} accessibilityLabel="Lendo a planilha…" />
        <Text accessibilityLiveRegion="polite">Lendo a planilha…</Text>
      </View>
    );
  }

  const example = TEMPLATE_EXAMPLES[0];
  return (
    <>
      <Text>
        Suba a planilha que você já tem (.xlsx ou CSV) ou cole a lista do WhatsApp. O arquivo é lido
        aqui no aparelho e não fica guardado.
      </Text>
      <FormMessage message={message} tone="error" />
      <Button label="Escolher a planilha" onPress={onPickFile} />

      {pasting ? (
        <View style={{ gap: theme.space[3] }}>
          <TextField
            label="Lista de alunos"
            hint="Uma pessoa por linha, ex.: João Silva - (12) 99123-4567 - mãe Maria"
            value={text}
            onChangeText={setText}
            multiline
            autoCorrect={false}
          />
          <Button
            label="Ler a lista"
            variant="secondary"
            disabled={text.trim() === ''}
            onPress={() => onPaste(text)}
          />
        </View>
      ) : (
        <Button label="Colar uma lista" variant="secondary" onPress={() => setPasting(true)} />
      )}

      <View style={{ gap: theme.space[3] }}>
        <Text variant="heading" accessibilityRole="header">
          Modelo de planilha
        </Text>
        <Text color="inkMuted">
          Prefere montar do zero? Use estas colunas, nesta ordem. As três primeiras são
          obrigatórias.
        </Text>
        <Card>
          {TEMPLATE_COLUMNS.map((column, index) => (
            <ListRow
              key={column}
              title={column}
              detail={`${index < TEMPLATE_REQUIRED_COLUMNS ? 'Obrigatória' : 'Opcional'} · ex.: ${example[index]}`}
              divider={index < TEMPLATE_COLUMNS.length - 1}
            />
          ))}
        </Card>
        <FormMessage message={templateMessage} tone="error" />
        <Button
          label="Baixar o modelo"
          variant="secondary"
          loading={downloading}
          onPress={async () => {
            setDownloading(true);
            setTemplateMessage(await downloadTemplate());
            setDownloading(false);
          }}
        />
      </View>

      {onImportTuition ? (
        <View style={{ gap: theme.space[3] }}>
          <Text variant="heading" accessibilityRole="header">
            Valores de mensalidade
          </Text>
          <Text color="inkMuted">
            Os alunos já estão cadastrados? Suba a planilha com o valor de cada um.
          </Text>
          <Button label="Importar mensalidades" variant="secondary" onPress={onImportTuition} />
        </View>
      ) : null}
    </>
  );
}
