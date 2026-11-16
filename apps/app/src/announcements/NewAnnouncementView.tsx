import {
  ANNOUNCEMENT_BODY_MAX,
  ANNOUNCEMENT_TITLE_MAX,
  announcementFormSchema,
  fieldErrors,
  textLength,
  withinSendingHours,
  type CreateAnnouncementResponse,
} from '@futfuture/shared';
import * as Crypto from 'expo-crypto';
import { useRouter } from 'expo-router';
import { useEffect, useMemo, useState } from 'react';
import { StyleSheet, View } from 'react-native';
import type { SchoolSummary } from '../auth/AuthProvider';
import { FormMessage } from '../auth/FormMessage';
import { listClassGroups, type ClassGroup, type Result } from '../classGroups/api';
import {
  Button,
  ChoiceList,
  ConfirmCard,
  FrameHeader,
  Screen,
  SelectableChip,
  Skeleton,
  Text,
  TextField,
} from '../components';
import { useTheme } from '../theme';
import { countRecipients, createAnnouncement, type CreateAnnouncementInput } from './api';
import { recipientsLabel, sendingHoursNote } from './format';

// Novo comunicado (tarefa 16, só dono e admin): título, texto e para quem (escola toda ou
// turmas). Antes de enviar, confirma com o número de responsáveis. O `requestId` nasce ao abrir
// a tela: tocar duas vezes em enviar não cria dois comunicados.

export interface NewAnnouncementApi {
  listClassGroups: (schoolId: string) => Promise<Result<ClassGroup[]>>;
  countRecipients: (schoolId: string, classGroupIds: readonly string[]) => Promise<Result<number>>;
  createAnnouncement: (
    input: CreateAnnouncementInput,
  ) => Promise<Result<CreateAnnouncementResponse>>;
  newRequestId: () => string;
}

const DEFAULT_API: NewAnnouncementApi = {
  listClassGroups,
  countRecipients,
  createAnnouncement,
  newRequestId: () => Crypto.randomUUID(),
};

type Errors = Partial<Record<'title' | 'body' | 'classGroupIds', string>>;
type Audience = 'school' | 'classes';

const AUDIENCE_OPTIONS = [
  { value: 'school', title: 'Escola toda', detail: 'Responsáveis de todos os alunos ativos' },
  {
    value: 'classes',
    title: 'Escolher turmas',
    detail: 'Só os responsáveis dos alunos das turmas',
  },
] as const;

/** Turmas ativas em ordem de nome (a ordem dos chips). */
export function selectableGroups(groups: readonly ClassGroup[]): ClassGroup[] {
  return groups
    .filter((g) => g.active)
    .sort((a, b) => a.name.localeCompare(b.name, 'pt-BR') || a.id.localeCompare(b.id));
}

interface NewAnnouncementViewProps {
  school: SchoolSummary;
  api?: NewAnnouncementApi;
  now?: () => Date;
  /** Depois de gravar (a tela real abre o comunicado). */
  onCreated?: (id: string) => void;
}

export function NewAnnouncementView({
  school,
  api = DEFAULT_API,
  now = () => new Date(),
  onCreated,
}: NewAnnouncementViewProps) {
  const theme = useTheme();
  const router = useRouter();
  const [requestId] = useState(() => api.newRequestId());
  const [title, setTitle] = useState('');
  const [body, setBody] = useState('');
  const [audience, setAudience] = useState<Audience>('school');
  const [selected, setSelected] = useState<ReadonlySet<string>>(new Set());
  const [groups, setGroups] = useState<ClassGroup[] | null>(null);
  // A contagem vale para uma escolha (`key`); mudou a escolha, a antiga some sozinha.
  const [counted, setCounted] = useState<{ key: string; count: number } | null>(null);
  const [errors, setErrors] = useState<Errors>({});
  const [formError, setFormError] = useState<string | null>(null);
  const [confirming, setConfirming] = useState(false);
  const [sending, setSending] = useState(false);

  useEffect(() => {
    let alive = true;
    void api.listClassGroups(school.id).then((result) => {
      if (!alive) return;
      setGroups(result.error === null ? selectableGroups(result.data) : []);
    });
    return () => {
      alive = false;
    };
  }, [api, school.id]);

  const classGroupIds = useMemo(
    () => (audience === 'school' ? [] : [...selected].sort()),
    [audience, selected],
  );

  const countKey = `${audience}:${classGroupIds.join(',')}`;
  const count = counted?.key === countKey ? counted.count : null;

  // Prévia "Vai para N responsáveis": recalcula quando muda para quem.
  useEffect(() => {
    if (audience === 'classes' && classGroupIds.length === 0) return;
    let alive = true;
    const timer = setTimeout(() => {
      void api.countRecipients(school.id, classGroupIds).then((result) => {
        if (alive && result.error === null) setCounted({ key: countKey, count: result.data });
      });
    }, 250);
    return () => {
      alive = false;
      clearTimeout(timer);
    };
  }, [api, school.id, audience, classGroupIds, countKey]);

  function toggle(id: string) {
    setSelected((previous) => {
      const next = new Set(previous);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  }

  function parse() {
    return announcementFormSchema.safeParse({ title, body, audience, classGroupIds });
  }

  function review() {
    setFormError(null);
    const parsed = parse();
    if (!parsed.success) {
      setErrors(fieldErrors<keyof Errors>(parsed.error));
      return;
    }
    setErrors({});
    if (count === 0) {
      setFormError('Essas turmas ainda não têm alunos com responsável.');
      return;
    }
    setConfirming(true);
  }

  async function send() {
    if (sending) return;
    const parsed = parse();
    if (!parsed.success) return;
    setSending(true);
    try {
      const result = await api.createAnnouncement({
        schoolId: school.id,
        requestId,
        title: parsed.data.title,
        body: parsed.data.body,
        classGroupIds: parsed.data.audience === 'school' ? [] : parsed.data.classGroupIds,
      });
      if (result.error !== null) {
        setFormError(result.error);
        setConfirming(false);
        return;
      }
      if (onCreated) onCreated(result.data.id);
      else router.replace({ pathname: '/comunicados/[id]', params: { id: result.data.id } });
    } finally {
      setSending(false);
    }
  }

  const withinHours = withinSendingHours(school.timezone, now());
  const preview =
    count === null ? null : (
      <Text variant="bodyStrong" testID="recipients-preview">
        {recipientsLabel(count)}
      </Text>
    );

  return (
    <Screen top={<FrameHeader title="Novo comunicado" fallbackHref="/comunicados" />}>
      <TextField
        label="Título"
        value={title}
        onChangeText={setTitle}
        error={errors.title}
        hint={`${textLength(title.trim())}/${ANNOUNCEMENT_TITLE_MAX} · Ex.: Treino de sábado cancelado`}
        autoCapitalize="sentences"
        testID="announcement-title"
      />
      <TextField
        label="Texto"
        value={body}
        onChangeText={setBody}
        error={errors.body}
        hint={`${textLength(body.trim())}/${ANNOUNCEMENT_BODY_MAX}`}
        autoCapitalize="sentences"
        multiline
        numberOfLines={8}
        textAlignVertical="top"
        testID="announcement-body"
      />
      <ChoiceList
        label="Para quem"
        options={AUDIENCE_OPTIONS}
        value={audience}
        onChange={(value) => setAudience(value as Audience)}
      />
      {audience === 'classes' ? (
        <View style={{ gap: theme.space[1] }}>
          <Text variant="label">Turmas</Text>
          {groups === null ? (
            <Skeleton accessibilityLabel="Carregando as turmas" />
          ) : groups.length === 0 ? (
            <Text color="inkMuted">Nenhuma turma ativa. Mande para a escola toda.</Text>
          ) : (
            <View style={[styles.chips, { gap: theme.space[2] }]} testID="class-group-chips">
              {groups.map((group) => (
                <SelectableChip
                  key={group.id}
                  label={group.name}
                  role="checkbox"
                  checked={selected.has(group.id)}
                  onPress={() => toggle(group.id)}
                  testID={`chip-${group.id}`}
                />
              ))}
            </View>
          )}
          {errors.classGroupIds ? (
            <Text variant="caption" color="danger" accessibilityLiveRegion="polite">
              {errors.classGroupIds}
            </Text>
          ) : null}
        </View>
      ) : null}
      <View style={{ gap: theme.space[1] }} accessibilityLiveRegion="polite">
        {preview}
        <Text color="inkMuted">{sendingHoursNote(withinHours)}</Text>
      </View>
      <FormMessage message={formError} tone="error" />
      {confirming ? (
        <ConfirmCard
          title={
            count === null
              ? 'Enviar o comunicado?'
              : `Enviar para ${count === 1 ? '1 responsável' : `${count} responsáveis`}?`
          }
          message={
            withinHours
              ? 'Cada responsável recebe um aviso com o título. Depois de enviado, não dá para desfazer.'
              : 'O aviso sai às 08:00. Até lá, dá para cancelar o envio na tela do comunicado.'
          }
          actions={[
            {
              label: withinHours ? 'Enviar agora' : 'Agendar para as 08:00',
              onPress: () => void send(),
              loading: sending,
            },
            { label: 'Voltar e editar', onPress: () => setConfirming(false) },
          ]}
        />
      ) : (
        <Button label="Enviar comunicado" onPress={review} testID="review-announcement" />
      )}
    </Screen>
  );
}

const styles = StyleSheet.create({
  chips: { flexDirection: 'row', flexWrap: 'wrap' },
});
