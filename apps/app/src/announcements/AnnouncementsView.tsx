import { useFocusEffect, useRouter } from 'expo-router';
import { Megaphone, Plus } from 'lucide-react-native';
import { useCallback, useState } from 'react';
import type { SchoolSummary } from '../auth/AuthProvider';
import { FormMessage } from '../auth/FormMessage';
import type { Result } from '../classGroups/api';
import {
  Button,
  Card,
  EmptyState,
  FrameHeader,
  ListRow,
  Screen,
  Skeleton,
  Tag,
} from '../components';
import { listAnnouncements, type Announcement } from './api';
import { listClassGroupNamesDefault } from './classGroupNames';
import { STATUS_TAG, audienceLabel, whenLabel } from './format';

// Lista de comunicados (tarefa 16). Dono e admin veem todos (agendados e cancelados também) e
// o "Novo comunicado"; o treinador vê só os enviados, sem o botão. Quem decide é o RLS.

export interface AnnouncementsListApi {
  listAnnouncements: (schoolId: string) => Promise<Result<Announcement[]>>;
  listClassGroupNames: (schoolId: string) => Promise<Result<ReadonlyMap<string, string>>>;
}

const DEFAULT_API: AnnouncementsListApi = {
  listAnnouncements,
  listClassGroupNames: listClassGroupNamesDefault,
};

type Load =
  | { status: 'loading' }
  | { status: 'error'; message: string }
  | { status: 'ready'; items: Announcement[]; names: ReadonlyMap<string, string> };

interface AnnouncementsViewProps {
  school: SchoolSummary;
  canWrite: boolean;
  api?: AnnouncementsListApi;
  /** Relógio da tela ("hoje", "amanhã"); os testes e o /dev/telas fixam. */
  now?: () => Date;
}

export function AnnouncementsView({
  school,
  canWrite,
  api = DEFAULT_API,
  now = () => new Date(),
}: AnnouncementsViewProps) {
  const router = useRouter();
  const [load, setLoad] = useState<Load>({ status: 'loading' });

  const fetchAll = useCallback(async () => {
    const [items, names] = await Promise.all([
      api.listAnnouncements(school.id),
      api.listClassGroupNames(school.id),
    ]);
    if (items.error !== null) setLoad({ status: 'error', message: items.error });
    else setLoad({ status: 'ready', items: items.data, names: names.data ?? new Map() });
  }, [api, school.id]);

  // Recarrega quando a tela volta a aparecer (depois de enviar ou cancelar).
  useFocusEffect(
    useCallback(() => {
      void fetchAll();
    }, [fetchAll]),
  );

  let content;
  if (load.status === 'loading') {
    content = (
      <Card>
        <Skeleton accessibilityLabel="Carregando os comunicados" />
      </Card>
    );
  } else if (load.status === 'error') {
    content = (
      <>
        <FormMessage message={load.message} tone="error" />
        <Button
          label="Tentar de novo"
          variant="secondary"
          onPress={() => {
            setLoad({ status: 'loading' });
            void fetchAll();
          }}
        />
      </>
    );
  } else if (load.items.length === 0) {
    content = (
      <EmptyState
        Icon={Megaphone}
        message={
          canWrite
            ? 'Nenhum comunicado ainda. Escreva o primeiro com o botão Novo comunicado.'
            : 'Nenhum comunicado enviado ainda.'
        }
      />
    );
  } else {
    const at = now();
    content = (
      <Card testID="announcements" hoverable={false}>
        {load.items.map((item, index) => {
          const tag = STATUS_TAG[item.status];
          const detail = `${audienceLabel(item.classGroupIds, load.names)} · ${whenLabel(item, school.timezone, at)}`;
          return (
            <ListRow
              key={item.id}
              title={item.title}
              detail={detail}
              divider={index < load.items.length - 1}
              accessibilityLabel={`${item.title}, ${tag.label}, ${detail}`}
              right={<Tag label={tag.label} tone={tag.tone} Icon={tag.Icon} />}
              onPress={() =>
                router.push({ pathname: '/comunicados/[id]', params: { id: item.id } })
              }
            />
          );
        })}
      </Card>
    );
  }

  return (
    <Screen
      width="page"
      top={
        <FrameHeader
          title="Comunicados"
          fallbackHref="/inicio"
          actions={
            canWrite ? (
              <Button
                label="Novo comunicado"
                Icon={Plus}
                variant="primaryOnFrame"
                onPress={() => router.push('/comunicados/novo')}
              />
            ) : undefined
          }
        />
      }
    >
      {content}
    </Screen>
  );
}
