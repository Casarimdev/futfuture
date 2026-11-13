import {
  inviteExpiryLabel,
  inviteMessage,
  inviteWhatsAppUrl,
  memberDisplayName,
  ROLE_LABELS,
  roleInSentence,
  type InviteRole,
  type MemberNameData,
  type TeamMember,
} from '@futfuture/shared';
import { useFocusEffect, useRouter } from 'expo-router';
import { Check, MessageCircle, Share2, Copy, UserPlus } from 'lucide-react-native';
import { useCallback, useEffect, useRef, useState, type ComponentRef } from 'react';
import { AccessibilityInfo, Linking, StyleSheet, View } from 'react-native';
import { FormMessage } from '../auth/FormMessage';
import type { Result } from '../classGroups/api';
import {
  Button,
  Card,
  ChoiceList,
  ConfirmCard,
  Dialog,
  FrameHeader,
  Screen,
  Skeleton,
  Tag,
  Text,
} from '../components';
import { useLayoutMode } from '../frame/useLayoutMode';
import { useTheme } from '../theme';
import * as realApi from './api';
import type { CreatedInvite, NameResult, PendingInvite } from './api';
import { MemberNameFields, useMemberNameForm } from './MemberNameForm';
import { CAN_COPY, copyOrShareInvite, inviteLink } from './inviteShare';

/** O que a tela usa para ler e gravar. O /dev/telas e os testes trocam. */
export interface TeamApi {
  listTeamMembers: (schoolId: string) => Promise<Result<TeamMember[]>>;
  listPendingInvites: (schoolId: string) => Promise<Result<PendingInvite[]>>;
  createInvite: (schoolId: string, role: InviteRole) => Promise<Result<CreatedInvite>>;
  revokeInvite: (inviteId: string) => Promise<Result<true>>;
  changeMemberRole: (memberId: string, role: InviteRole) => Promise<Result<true>>;
  removeMember: (memberId: string) => Promise<Result<true>>;
  setMemberName: (memberId: string, names: MemberNameData) => Promise<NameResult>;
}

const DEFAULT_API: TeamApi = realApi;

const OPEN_FAILED_MESSAGE =
  'Não deu para abrir o WhatsApp. Confira se ele está instalado ou copie o link.';
const COPY_FAILED_MESSAGE = CAN_COPY
  ? 'Não deu para copiar. Selecione o link acima e copie à mão.'
  : 'Não deu para compartilhar. Selecione o link acima e copie à mão.';

const ROLE_OPTIONS = [
  {
    value: 'coach',
    title: ROLE_LABELS.coach,
    detail:
      'Faz a chamada e vê turmas e alunos. Não vê o financeiro nem os dados dos responsáveis.',
  },
  {
    value: 'admin',
    title: ROLE_LABELS.admin,
    detail: 'Cadastra alunos e turmas e vê o financeiro. Não mexe na equipe.',
  },
] as const;

function otherRole(role: InviteRole): InviteRole {
  return role === 'coach' ? 'admin' : 'coach';
}

const ROLE_CHANGE_MESSAGE: Record<InviteRole, string> = {
  admin:
    'Essa pessoa vai poder cadastrar alunos e turmas e ver o financeiro. Só não mexe na equipe.',
  coach:
    'Essa pessoa vai fazer a chamada e ver turmas e alunos, sem o financeiro nem os dados dos responsáveis.',
};

type Load =
  | { status: 'loading' }
  | { status: 'error'; message: string }
  | { status: 'ready'; members: TeamMember[]; invites: PendingInvite[] };

/**
 * Convite aberto no topo da tela. O link (com o token) vive só aqui, no estado desta tela: some
 * ao tocar em "Pronto", ao sair da tela e ao fechar o app. Nunca em estado global nem storage.
 */
type Panel =
  | { step: 'closed' }
  | { step: 'choose'; role: InviteRole; busy: boolean; error: string | null }
  | {
      step: 'ready';
      role: InviteRole;
      invite: CreatedInvite;
      link: string;
      copied: boolean;
      error: string | null;
    };

type Confirm =
  | null
  | { kind: 'role'; member: TeamMember; to: InviteRole }
  | { kind: 'remove'; member: TeamMember };

interface TeamViewProps {
  school: { id: string; name: string };
  api?: TeamApi;
}

export function TeamView({ school, api = DEFAULT_API }: TeamViewProps) {
  const theme = useTheme();
  const wide = useLayoutMode() === 'wide';
  const [load, setLoad] = useState<Load>({ status: 'loading' });
  const [panel, setPanel] = useState<Panel>({ step: 'closed' });
  const [confirm, setConfirm] = useState<Confirm>(null);
  const [busy, setBusy] = useState(false);
  // Convite com a confirmação de cancelar aberta.
  const [revoking, setRevoking] = useState<string | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);
  const router = useRouter();
  // Pessoa com a janela "Editar nome" aberta (só o dono chega nesta tela).
  const [editing, setEditing] = useState<TeamMember | null>(null);
  const nameForm = useMemberNameForm(
    useCallback(
      (names: MemberNameData) =>
        editing
          ? api.setMemberName(editing.member_id, names)
          : Promise.resolve({ data: null, error: '', field: null }),
      [api, editing],
    ),
  );

  const fetchAll = useCallback(async () => {
    const [members, invites] = await Promise.all([
      api.listTeamMembers(school.id),
      api.listPendingInvites(school.id),
    ]);
    if (members.error !== null) return { status: 'error', message: members.error } as const;
    if (invites.error !== null) return { status: 'error', message: invites.error } as const;
    return { status: 'ready', members: members.data, invites: invites.data } as const;
  }, [api, school.id]);

  // Lê ao entrar e de novo ao voltar para a tela (ex.: de "Meus dados"), sem apagar a lista que
  // já está na tela. Saiu da tela: o link do convite, as confirmações e a janela abertas somem.
  useFocusEffect(
    useCallback(() => {
      let active = true;
      void fetchAll().then((next) => {
        if (active) setLoad(next);
      });
      return () => {
        active = false;
        setPanel({ step: 'closed' });
        setConfirm(null);
        setRevoking(null);
        setEditing(null);
      };
    }, [fetchAll]),
  );

  function openNameEditor(member: TeamMember) {
    setActionError(null);
    setConfirm(null);
    nameForm.reset({ fullName: member.full_name, nickname: member.nickname });
    setEditing(member);
  }

  async function saveName() {
    if (await nameForm.submit()) {
      setEditing(null);
      await refresh();
    }
  }

  async function refresh() {
    setLoad(await fetchAll());
  }

  async function run(action: () => Promise<Result<true>>) {
    setBusy(true);
    setActionError(null);
    const { error } = await action();
    setBusy(false);
    setConfirm(null);
    setRevoking(null);
    if (error) setActionError(error);
    await refresh();
  }

  async function create(role: InviteRole) {
    setPanel({ step: 'choose', role, busy: true, error: null });
    const { data, error } = await api.createInvite(school.id, role);
    if (error !== null) {
      setPanel({ step: 'choose', role, busy: false, error });
      return;
    }
    setPanel({
      step: 'ready',
      role,
      invite: data,
      link: inviteLink(data.token),
      copied: false,
      error: null,
    });
    await refresh();
  }

  let panelCard = null;
  if (panel.step === 'choose') {
    panelCard = (
      <Card hoverable={false} testID="invite-panel">
        <PanelHeading key="novo" title="Novo convite" />
        <Text color="inkMuted">
          O link vale por 7 dias e serve para uma pessoa só. Quem abrir cria a conta (ou entra) e já
          aparece aqui.
        </Text>
        <ChoiceList
          label="Função"
          options={ROLE_OPTIONS}
          value={panel.role}
          onChange={(value) => setPanel({ ...panel, role: value as InviteRole, error: null })}
        />
        <FormMessage message={panel.error} tone="error" />
        <View style={[styles.actions, wide && styles.row, { gap: theme.space[3] }]}>
          <Button
            label="Criar link do convite"
            loading={panel.busy}
            onPress={() => void create(panel.role)}
          />
          <Button
            label="Cancelar"
            variant="secondary"
            onPress={() => setPanel({ step: 'closed' })}
          />
        </View>
      </Card>
    );
  } else if (panel.step === 'ready') {
    const message = inviteMessage({
      schoolName: school.name,
      role: panel.role,
      link: panel.link,
      expiresAt: panel.invite.expiresAt,
    });
    const ready = panel;
    panelCard = (
      <Card hoverable={false} testID="invite-panel">
        <PanelHeading key="pronto" title="Convite pronto" />
        <Text>
          Mande o link para a pessoa que vai entrar na função de {roleInSentence(panel.role)}. Ele
          vale até {inviteExpiryLabel(panel.invite.expiresAt)} e só pode ser usado uma vez.
        </Text>
        <View
          style={{
            backgroundColor: theme.colors.surface,
            borderColor: theme.colors.border,
            borderWidth: theme.line.border,
            borderRadius: theme.radius.md,
            padding: theme.space[3],
          }}
        >
          <Text selectable testID="invite-link">
            {panel.link}
          </Text>
        </View>
        <Text variant="caption" color="inkMuted">
          Por segurança, o link aparece só agora. Se sair desta tela sem mandar, cancele o convite
          abaixo e crie outro.
        </Text>
        <FormMessage message={panel.error} tone="error" />
        <View style={[styles.actions, wide && styles.row, { gap: theme.space[3] }]}>
          <Button
            label="Mandar pelo WhatsApp"
            Icon={MessageCircle}
            onPress={async () => {
              try {
                await Linking.openURL(inviteWhatsAppUrl(message));
              } catch {
                setPanel({ ...ready, error: OPEN_FAILED_MESSAGE });
              }
            }}
          />
          <Button
            label={CAN_COPY ? 'Copiar link' : 'Compartilhar'}
            Icon={CAN_COPY ? Copy : Share2}
            variant="secondary"
            onPress={async () => {
              const ok = await copyOrShareInvite(ready.link, message);
              setPanel({
                ...ready,
                copied: ok && CAN_COPY,
                error: ok ? null : COPY_FAILED_MESSAGE,
              });
            }}
          />
          <Button label="Pronto" variant="secondary" onPress={() => setPanel({ step: 'closed' })} />
        </View>
        <View accessibilityLiveRegion="polite" aria-live="polite">
          {panel.copied ? <Tag label="Link copiado" Icon={Check} /> : null}
        </View>
      </Card>
    );
  }

  let content;
  if (load.status === 'loading') {
    content = <Skeleton accessibilityLabel="Carregando a equipe" />;
  } else if (load.status === 'error') {
    content = (
      <>
        <FormMessage message={load.message} tone="error" />
        <Button
          label="Tentar de novo"
          variant="secondary"
          onPress={() => {
            setLoad({ status: 'loading' });
            void refresh();
          }}
        />
      </>
    );
  } else {
    const { members, invites } = load;
    const me = members.find((member) => member.is_me);
    content = (
      <>
        {me && !me.full_name ? (
          <Card hoverable={false} testID="name-notice">
            <Text variant="heading" accessibilityRole="header">
              Como você quer aparecer na equipe?
            </Text>
            <Text>
              Hoje a equipe vê você só pelo e-mail. Informe seu nome completo e, se quiser, um
              apelido.
            </Text>
            {/* Na web larga, o botão no tamanho do texto (no celular, a largura toda). */}
            <View style={wide && styles.start}>
              <Button
                label="Informar meu nome"
                variant="secondary"
                onPress={() => router.push('/meus-dados')}
              />
            </View>
          </Card>
        ) : null}
        <Card hoverable={false} testID="team-members">
          <Text variant="heading" accessibilityRole="header">
            Pessoas na equipe
          </Text>
          <FormMessage message={actionError} tone="error" />
          {members.map((member, index) => (
            <MemberRow
              key={member.member_id}
              member={member}
              wide={wide}
              divider={index < members.length - 1}
              confirm={confirm?.member.member_id === member.member_id ? confirm : null}
              busy={busy}
              onAsk={(next) => {
                setActionError(null);
                setConfirm(next);
              }}
              onCancel={() => setConfirm(null)}
              onChangeRole={(to) => run(() => api.changeMemberRole(member.member_id, to))}
              onRemove={() => run(() => api.removeMember(member.member_id))}
              onEditName={() => openNameEditor(member)}
            />
          ))}
        </Card>
        <Dialog
          visible={editing !== null}
          onClose={() => setEditing(null)}
          title={editing?.is_me ? 'Editar meu nome' : 'Editar nome'}
          testID="name-dialog"
        >
          {editing ? (
            <>
              <Text color="inkMuted">
                {editing.is_me
                  ? `Você entra com ${editing.email}.`
                  : `Nome de quem entra com ${editing.email}.`}
              </Text>
              <MemberNameFields
                form={nameForm}
                self={editing.is_me}
                onSubmitEditing={() => void saveName()}
              />
              <FormMessage message={nameForm.formError} tone="error" />
              <Button label="Salvar" loading={nameForm.saving} onPress={() => void saveName()} />
            </>
          ) : null}
        </Dialog>
        {invites.length > 0 ? (
          <Card hoverable={false} testID="team-invites">
            <Text variant="heading" accessibilityRole="header">
              Convites esperando resposta
            </Text>
            {invites.map((invite, index) => {
              const until = inviteExpiryLabel(invite.expiresAt);
              return (
                <View
                  key={invite.id}
                  testID="invite-row"
                  style={[
                    styles.item,
                    wide && revoking !== invite.id && styles.row,
                    { gap: theme.space[3], paddingVertical: theme.space[3] },
                    index < invites.length - 1 && {
                      borderBottomWidth: theme.line.border,
                      borderBottomColor: theme.colors.border,
                    },
                  ]}
                >
                  <View style={styles.fill}>
                    <Text variant="bodyStrong">{ROLE_LABELS[invite.role]}</Text>
                    <Text variant="caption" color="inkMuted">
                      Vale até {until}
                    </Text>
                  </View>
                  {revoking === invite.id ? (
                    <ConfirmCard
                      title="Cancelar este convite?"
                      message="O link deixa de funcionar. Para convidar a pessoa de novo, crie outro convite."
                      actions={[
                        {
                          label: 'Cancelar convite',
                          loading: busy,
                          onPress: () => run(() => api.revokeInvite(invite.id)),
                        },
                        { label: 'Manter convite', onPress: () => setRevoking(null) },
                      ]}
                    />
                  ) : (
                    <Button
                      label="Cancelar convite"
                      accessibilityLabel={`Cancelar o convite de ${roleInSentence(invite.role)} que vale até ${until}`}
                      variant="secondary"
                      disabled={busy}
                      onPress={() => {
                        setActionError(null);
                        setRevoking(invite.id);
                      }}
                    />
                  )}
                </View>
              );
            })}
          </Card>
        ) : null}
      </>
    );
  }

  return (
    <Screen
      width="page"
      top={
        <FrameHeader
          // No celular a Equipe abre do fim do Início (não está na barra de baixo): volta para lá.
          back={!wide}
          fallbackHref="/inicio"
          title="Equipe"
          actions={
            // Com o convite aberto, o botão principal é o dele (um principal por vez).
            panel.step === 'closed' ? (
              <Button
                label="Convidar pessoa"
                Icon={UserPlus}
                variant="primaryOnFrame"
                onPress={() => {
                  setActionError(null);
                  setPanel({ step: 'choose', role: 'coach', busy: false, error: null });
                }}
              />
            ) : undefined
          }
        />
      }
    >
      {panelCard}
      {content}
    </Screen>
  );
}

/**
 * Título do painel do convite. Ao aparecer (abrir, ou o link ficar pronto), o leitor de tela vai
 * para ele: o botão "Convidar pessoa", que tinha o foco, some. Na web, a região viva anuncia.
 */
function PanelHeading({ title }: { title: string }) {
  const ref = useRef<ComponentRef<typeof View>>(null);
  useEffect(() => {
    if (ref.current && typeof AccessibilityInfo.sendAccessibilityEvent === 'function') {
      AccessibilityInfo.sendAccessibilityEvent(ref.current, 'focus');
    }
  }, []);
  return (
    <View ref={ref} accessible accessibilityRole="header" accessibilityLiveRegion="polite">
      <Text variant="heading">{title}</Text>
    </View>
  );
}

interface MemberRowProps {
  member: TeamMember;
  wide: boolean;
  divider: boolean;
  confirm: Confirm;
  busy: boolean;
  onAsk: (confirm: Exclude<Confirm, null>) => void;
  onCancel: () => void;
  onChangeRole: (to: InviteRole) => void;
  onRemove: () => void;
  onEditName: () => void;
}

function MemberRow({
  member,
  wide,
  divider,
  confirm,
  busy,
  onAsk,
  onCancel,
  onChangeRole,
  onRemove,
  onEditName,
}: MemberRowProps) {
  const theme = useTheme();
  const { role, email } = member;
  // Apelido, senão nome, senão e-mail (membro antigo). O e-mail vai embaixo quando não é o título.
  const name = memberDisplayName(member);
  // Linha do dono (e a de quem está usando): sem trocar nem remover. O banco também recusa.
  const editable = role !== 'owner' && !member.is_me;

  let actions;
  if (editable && confirm?.kind === 'role') {
    actions = (
      <ConfirmCard
        title={`Mudar a função de ${name} para ${roleInSentence(confirm.to)}?`}
        message={ROLE_CHANGE_MESSAGE[confirm.to]}
        actions={[
          {
            label: `Mudar para ${roleInSentence(confirm.to)}`,
            loading: busy,
            onPress: () => onChangeRole(confirm.to),
          },
          { label: 'Cancelar', onPress: onCancel },
        ]}
      />
    );
  } else if (editable && confirm?.kind === 'remove') {
    actions = (
      <ConfirmCard
        title={`Remover ${name} da equipe?`}
        message="A pessoa perde o acesso à escola na hora. Para voltar, precisa de um convite novo."
        actions={[
          { label: 'Remover da equipe', loading: busy, onPress: onRemove },
          { label: 'Cancelar', onPress: onCancel },
        ]}
      />
    );
  } else {
    const to = editable ? otherRole(role as InviteRole) : null;
    actions = (
      <View style={[styles.actions, styles.row, styles.wrap, { gap: theme.space[3] }]}>
        <Button
          label="Editar nome"
          accessibilityLabel={member.is_me ? 'Editar meu nome' : `Editar o nome de ${name}`}
          variant="secondary"
          disabled={busy}
          onPress={onEditName}
        />
        {to ? (
          <>
            <Button
              label={`Mudar para ${roleInSentence(to)}`}
              accessibilityLabel={`Mudar a função de ${name} para ${roleInSentence(to)}`}
              variant="secondary"
              disabled={busy}
              onPress={() => onAsk({ kind: 'role', member, to })}
            />
            <Button
              label="Remover"
              accessibilityLabel={`Remover ${name} da equipe`}
              variant="secondary"
              disabled={busy}
              onPress={() => onAsk({ kind: 'remove', member })}
            />
          </>
        ) : null}
      </View>
    );
  }

  return (
    <View
      testID="member-row"
      style={[
        styles.item,
        wide && !confirm && styles.row,
        { gap: theme.space[3], paddingVertical: theme.space[3] },
        divider && { borderBottomWidth: theme.line.border, borderBottomColor: theme.colors.border },
      ]}
    >
      <View style={styles.fill}>
        <Text variant="bodyStrong" style={styles.email}>
          {name}
        </Text>
        {name !== email ? (
          <Text variant="caption" color="inkMuted" style={styles.email}>
            {email}
          </Text>
        ) : null}
        <View style={[styles.row, styles.wrap, { gap: theme.space[2] }]}>
          <Text variant="caption" color="inkMuted">
            {ROLE_LABELS[role]}
          </Text>
          {member.is_me ? <Tag label="Você" /> : null}
        </View>
      </View>
      {actions}
    </View>
  );
}

const styles = StyleSheet.create({
  item: { alignItems: 'stretch' },
  row: { flexDirection: 'row', alignItems: 'center' },
  wrap: { flexWrap: 'wrap' },
  fill: { flexGrow: 1, flexShrink: 1 },
  actions: { alignItems: 'stretch' },
  start: { flexDirection: 'row' },
  // E-mail sem espaço não pode empurrar a linha para fora da tela.
  email: { flexShrink: 1 },
});
