import { whatsAppLink } from '@futfuture/shared';
import { Check } from 'lucide-react-native';
import { useEffect, useState } from 'react';
import { ActivityIndicator, Linking, StyleSheet, View } from 'react-native';
import { FormMessage } from '../auth/FormMessage';
import { Button, Dialog, Tag, Text } from '../components';
import { getStudentContacts, type StudentContact } from '../students/api';
import type { Result } from '../classGroups/api';
import { useTheme } from '../theme';

export interface WhatsAppItem {
  /** Id do aluno. */
  id: string;
  name: string;
  /** Linha de apoio ("Faltou aos 2 últimos treinos", "Venceu em 10 de outubro · R$ 150,00"). */
  detail: string;
  /**
   * Texto pronto para o responsável. `link`: o link da página do responsável, quando o painel
   * cria um (cobrança, tarefa 17); `null` nos outros.
   */
  message: (guardianName: string, link: string | null) => string;
}

export interface WhatsAppPanelProps {
  visible: boolean;
  onClose: () => void;
  /** "Sumidos dos treinos", "Mensalidades atrasadas". */
  title: string;
  /** Verbo do botão de cada linha: "Mandar mensagem" ou "Cobrar". */
  action: 'Mandar mensagem' | 'Cobrar';
  items: readonly WhatsAppItem[];
  /** De onde vêm os contatos. Padrão: o banco (só a tela /dev/telas troca, com dados fictícios). */
  loadContacts?: (ids: string[]) => Promise<Result<StudentContact[]>>;
  /**
   * Cria o link da página do responsável antes de abrir o WhatsApp (cobrança). Sem ele, a
   * mensagem vai sem link. Erro: a frase na tela, sem abrir o WhatsApp.
   */
  linkFor?: (guardianId: string) => Promise<Result<{ url: string }>>;
}

const loadFromDatabase = (ids: string[]) => getStudentContacts(ids, true);

/** Só monta enquanto aberto: ao abrir de novo, contatos lidos de novo e nenhuma linha marcada. */
export function WhatsAppPanel(props: WhatsAppPanelProps) {
  return props.visible ? <OpenPanel {...props} /> : null;
}

const OPEN_FAILED_MESSAGE =
  'Não deu para abrir o WhatsApp. Confira se ele está instalado e tente de novo.';

type Contacts =
  | { status: 'loading' }
  | { status: 'error'; message: string }
  | { status: 'ready'; byId: ReadonlyMap<string, StudentContact> };

/**
 * Lista para mandar a mensagem pronta a cada responsável pelo WhatsApp do próprio dono (`wa.me`
 * abre uma conversa por vez). Numa janela (`Dialog`): centralizada na web larga, tela cheia no
 * celular. Quando nome e botão não cabem lado a lado, o botão vai para baixo do nome. O telefone
 * só é lido quando o painel abre (owner e admin). Depois de abrir, a linha mostra "Aberto no
 * WhatsApp" enquanto o painel estiver aberto; nada é gravado.
 */
function OpenPanel({
  visible,
  onClose,
  title,
  action,
  items,
  loadContacts = loadFromDatabase,
  linkFor,
}: WhatsAppPanelProps) {
  const theme = useTheme();
  // Largura da lista: abaixo de `size-content-max`, nome em cima e botão embaixo.
  const [listWidth, setListWidth] = useState<number | null>(null);
  const stacked = listWidth !== null && listWidth < theme.size.contentMax;
  const [contacts, setContacts] = useState<Contacts>({ status: 'loading' });
  const [opened, setOpened] = useState<ReadonlySet<string>>(new Set());
  const [openError, setOpenError] = useState<string | null>(null);
  const idsKey = items.map((item) => item.id).join(',');

  useEffect(() => {
    let current = true;
    void loadContacts(idsKey ? idsKey.split(',') : []).then((result) => {
      if (!current) return;
      setContacts(
        result.error === null
          ? { status: 'ready', byId: new Map(result.data.map((row) => [row.id, row])) }
          : { status: 'error', message: result.error },
      );
    });
    return () => {
      current = false;
    };
  }, [idsKey, loadContacts]);

  async function open(item: WhatsAppItem, guardian: { id: string; name: string; phone: string }) {
    setOpenError(null);
    let link: string | null = null;
    if (linkFor) {
      const issued = await linkFor(guardian.id);
      if (issued.error !== null) {
        setOpenError(issued.error);
        return;
      }
      link = issued.data.url;
    }
    try {
      await Linking.openURL(whatsAppLink(guardian.phone, item.message(guardian.name, link)));
      setOpened((previous) => new Set(previous).add(item.id));
    } catch {
      setOpenError(OPEN_FAILED_MESSAGE);
    }
  }

  let body;
  if (contacts.status === 'loading') {
    body = (
      <ActivityIndicator color={theme.colors.brand} accessibilityLabel="Carregando os contatos" />
    );
  } else if (contacts.status === 'error') {
    body = <FormMessage message={contacts.message} tone="error" />;
  } else {
    body = (
      <View
        testID="whatsapp-list"
        onLayout={(event) => setListWidth(event.nativeEvent.layout.width)}
      >
        <FormMessage message={openError} tone="error" />
        {items.map((item, index) => {
          const guardian = contacts.byId.get(item.id)?.guardian ?? null;
          // Depois de abrir, o botão sai e o aviso fica embaixo do nome (sem espremer o nome).
          const isOpened = opened.has(item.id);
          let right = null;
          if (!isOpened && guardian) {
            right = (
              <Button
                label={action}
                accessibilityLabel={
                  action === 'Cobrar'
                    ? `Cobrar o responsável de ${item.name}`
                    : `Mandar mensagem para o responsável de ${item.name}`
                }
                variant="secondary"
                onPress={() => void open(item, guardian)}
              />
            );
          } else if (!isOpened) {
            right = (
              <Text variant="caption" color="inkMuted">
                Sem responsável cadastrado
              </Text>
            );
          }
          return (
            <View
              key={item.id}
              testID={`whatsapp-${item.id}`}
              style={[
                stacked ? styles.stacked : styles.row,
                { gap: stacked ? theme.space[2] : theme.space[3], paddingVertical: theme.space[2] },
                index < items.length - 1 && {
                  borderBottomWidth: theme.line.border,
                  borderBottomColor: theme.colors.border,
                },
              ]}
            >
              <View style={[!stacked && styles.fill, { gap: theme.space[1] }]}>
                <Text variant="bodyStrong">{item.name}</Text>
                <Text variant="caption" color="inkMuted">
                  {item.detail}
                </Text>
                {isOpened ? <Tag label="Aberto no WhatsApp" Icon={Check} /> : null}
              </View>
              {right}
            </View>
          );
        })}
      </View>
    );
  }

  return (
    <Dialog visible={visible} onClose={onClose} title={title} testID="whatsapp-panel">
      {body}
    </Dialog>
  );
}

const styles = StyleSheet.create({
  fill: { flex: 1 },
  row: { flexDirection: 'row', alignItems: 'center' },
  // Botão embaixo do nome, na largura da linha (alvo de toque grande no celular).
  stacked: { flexDirection: 'column' },
});
