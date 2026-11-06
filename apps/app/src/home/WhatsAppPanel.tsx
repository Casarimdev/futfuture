import { whatsAppLink } from '@futfuture/shared';
import { Check, X } from 'lucide-react-native';
import { useEffect, useState, type ComponentRef, type RefObject } from 'react';
import { ActivityIndicator, Linking, ScrollView, StyleSheet, View } from 'react-native';
import { FormMessage } from '../auth/FormMessage';
import { Button, Popover, Tag, Text } from '../components';
import { useLayoutMode } from '../frame/useLayoutMode';
import { getStudentContacts, type StudentContact } from '../students/api';
import type { Result } from '../classGroups/api';
import { useTheme } from '../theme';

export interface WhatsAppItem {
  /** Id do aluno. */
  id: string;
  name: string;
  /** Linha de apoio ("Faltou aos 2 últimos treinos", "Venceu em 10 de outubro · R$ 150,00"). */
  detail: string;
  /** Texto pronto para o responsável (`null` se não dá para montar). */
  message: (guardianName: string) => string;
}

export interface WhatsAppPanelProps {
  visible: boolean;
  onClose: () => void;
  /** O botão que abriu o painel (web larga: o balão aparece colado nele). */
  anchorRef: RefObject<ComponentRef<typeof View> | null>;
  /** "Sumidos dos treinos", "Mensalidades atrasadas". */
  title: string;
  /** Verbo do botão de cada linha: "Mandar mensagem" ou "Cobrar". */
  action: 'Mandar mensagem' | 'Cobrar';
  items: readonly WhatsAppItem[];
  /** De onde vêm os contatos. Padrão: o banco (só a tela /dev/telas troca, com dados fictícios). */
  loadContacts?: (ids: string[]) => Promise<Result<StudentContact[]>>;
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
 * abre uma conversa por vez). Web larga: balão ancorado no botão; celular: tela cheia. O telefone
 * só é lido quando o painel abre (owner e admin). Depois de abrir, a linha mostra "Aberto no
 * WhatsApp" enquanto o painel estiver aberto; nada é gravado.
 */
function OpenPanel({
  visible,
  onClose,
  anchorRef,
  title,
  action,
  items,
  loadContacts = loadFromDatabase,
}: WhatsAppPanelProps) {
  const theme = useTheme();
  const wide = useLayoutMode() === 'wide';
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

  async function open(item: WhatsAppItem, guardian: { name: string; phone: string }) {
    setOpenError(null);
    try {
      await Linking.openURL(whatsAppLink(guardian.phone, item.message(guardian.name)));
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
      <>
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
                styles.row,
                { gap: theme.space[3], paddingVertical: theme.space[2] },
                index < items.length - 1 && {
                  borderBottomWidth: theme.line.border,
                  borderBottomColor: theme.colors.border,
                },
              ]}
            >
              <View style={[styles.fill, { gap: theme.space[1] }]}>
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
      </>
    );
  }

  const heading = (
    <Text variant="heading" accessibilityRole="header">
      {title}
    </Text>
  );

  if (wide) {
    return (
      <Popover
        visible={visible}
        onClose={onClose}
        anchorRef={anchorRef}
        accessibilityLabel={title}
        testID="whatsapp-panel"
      >
        {heading}
        <ScrollView style={{ maxHeight: theme.size.popover * 1.5 }}>{body}</ScrollView>
      </Popover>
    );
  }

  // Celular: tela cheia na camada de cima, abaixo da barra de status (área segura).
  return (
    <Popover
      visible={visible}
      onClose={onClose}
      fullScreen
      accessibilityLabel={title}
      testID="whatsapp-panel"
    >
      <View
        testID="whatsapp-panel-header"
        style={[
          styles.header,
          {
            paddingHorizontal: theme.space[4],
            paddingVertical: theme.space[2],
            gap: theme.space[3],
            borderBottomWidth: theme.line.border,
            borderBottomColor: theme.colors.border,
          },
        ]}
      >
        <View style={styles.fill}>{heading}</View>
        <Button label="Fechar" Icon={X} variant="secondary" onPress={onClose} />
      </View>
      <ScrollView
        style={styles.fill}
        contentContainerStyle={{ padding: theme.space[4], gap: theme.space[2] }}
      >
        {body}
      </ScrollView>
    </Popover>
  );
}

const styles = StyleSheet.create({
  fill: { flex: 1 },
  row: { flexDirection: 'row', alignItems: 'center' },
  header: { flexDirection: 'row', alignItems: 'center' },
});
