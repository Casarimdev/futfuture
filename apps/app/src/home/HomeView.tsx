import {
  formatHomeDate,
  formatSessionDateLong,
  greeting,
  homeSubtitle,
  isNewThisMonth,
  missingStudents,
  rolePermissions,
  schoolTime,
  schoolToday,
  todaySessions,
  topStreaks,
  weekPresence,
  type MissingCandidate,
} from '@futfuture/shared';
import { useRouter } from 'expo-router';
import { CalendarCheck, Plus } from 'lucide-react-native';
import { useRef, useState, type ComponentRef, type ReactNode } from 'react';
import { Platform, StyleSheet, View, type ScrollViewInstance } from 'react-native';
import { FormMessage } from '../auth/FormMessage';
import { DEFAULT_SCHOOL_TIMEZONE, type SchoolSummary } from '../auth/AuthProvider';
import { Button, Card, FrameHeader, Screen, Skeleton } from '../components';
import { useLayoutMode } from '../frame/useLayoutMode';
import { FirstStepsCard, firstStepsDone } from './FirstStepsCard';
import { MissingStudentsCard, type MissingRow } from './MissingStudentsCard';
import {
  ActiveStudentsCard,
  MissingCountCard,
  OverdueCard,
  ReceivedCard,
  TodayAttendanceCard,
  WeekPresenceCard,
} from './SummaryCards';
import { SummaryCarousel } from './SummaryCarousel';
import { TodaySessionsCard } from './TodaySessionsCard';
import { TopStreaksCard } from './TopStreaksCard';
import { WeekScheduleCard } from './WeekScheduleCard';
import { isDemoMode } from '../lib/env';
import { useReducedMotion, useTheme } from '../theme';
import type { FinanceSummary } from '../finance/financeSummary';
import type { StudentContact } from '../students/api';
import type { Result } from '../classGroups/api';
import type { StudentAttendance } from '../attendance/api';
import type { HomeCore, Section } from './useHomeData';

export interface HomeViewProps {
  school: SchoolSummary | null;
  /** Agora (o relógio do app); "hoje" e a hora são os do fuso da escola. */
  at: Date;
  core: Section<HomeCore>;
  history: Section<StudentAttendance[]>;
  finance: FinanceSummary | null;
  retryCore: () => void;
  retryHistory: () => void;
  onSignOut: () => void;
  /** De onde as listas do WhatsApp leem os contatos. Padrão: o banco (só /dev/telas troca). */
  loadContacts?: (ids: string[]) => Promise<Result<StudentContact[]>>;
  /** Link da página do responsável na cobrança. Padrão: a API (só /dev/telas troca). */
  linkFor?: (guardianId: string) => Promise<Result<{ url: string }>>;
}

/**
 * O início do dono (desenho da direção A), só apresentação: os dados vêm de quem usa (a tela
 * /inicio, pelo useHomeData; a /dev/telas, com dados fictícios).
 */
export function HomeView({
  school,
  at,
  core,
  history,
  finance,
  retryCore,
  retryHistory,
  onSignOut,
  loadContacts,
  linkFor,
}: HomeViewProps) {
  const router = useRouter();
  const theme = useTheme();
  const wide = useLayoutMode() === 'wide';
  const reducedMotion = useReducedMotion();
  const scrollRef = useRef<ScrollViewInstance>(null);
  const weekRef = useRef<ComponentRef<typeof View>>(null);
  // Largura do conteúdo: as duas colunas (3:2) só ficam lado a lado se a da direita tiver pelo
  // menos `size-column-min`; abaixo disso (ex.: 768 px), uma coluna só. Antes da medida, lado a
  // lado, como no computador.
  const [contentWidth, setContentWidth] = useState<number | null>(null);
  const columnGap = theme.space[6];
  const twoColumns =
    wide && (contentWidth === null || ((contentWidth - columnGap) * 2) / 5 >= theme.size.columnMin);
  const timezone = school?.timezone ?? DEFAULT_SCHOOL_TIMEZONE;
  const today = schoolToday(timezone, at);
  // O coach não cadastra aluno (o banco recusa); o botão nem aparece para ele.
  // Pela escola recebida (o /dev/telas troca o papel), não pelo login.
  const permissions = rolePermissions(school?.role ?? 'coach');
  const canAddStudents = permissions.manageStudents;
  // Só owner e admin leem telefones dos responsáveis.
  const canMessage = permissions.viewGuardians;

  const actions = (
    <>
      {canAddStudents ? (
        <Button
          label="Novo aluno"
          Icon={Plus}
          variant="ghostOnFrame"
          onPress={() => router.push('/alunos/novo')}
        />
      ) : null}
      <Button
        label="Fazer chamada"
        Icon={CalendarCheck}
        variant="primaryOnFrame"
        onPress={() => router.navigate('/chamada')}
      />
    </>
  );

  const coreData = core.status === 'ready' ? core.data : null;
  const sessionsToday = coreData
    ? todaySessions(coreData.groups, coreData.weekSessions, today, schoolTime(timezone, at))
    : null;

  // Sumidos e sequências: as presenças com os nomes dos alunos ativos.
  const names = new Map(coreData?.students.map((student) => [student.id, student.name]));
  const candidates: MissingCandidate[] =
    coreData && history.status === 'ready'
      ? history.data.flatMap((item) => {
          const name = names.get(item.studentId);
          return name === undefined
            ? []
            : [
                {
                  id: item.studentId,
                  name,
                  active: true,
                  history: item.history,
                  recent: item.recent,
                },
              ];
        })
      : [];
  const groupNames = new Map(coreData?.groups.map((group) => [group.id, group.name]));
  const missing:
    | { status: 'loading' }
    | { status: 'error'; message: string }
    | { status: 'ready'; rows: MissingRow[] } =
    history.status === 'error'
      ? history
      : history.status === 'loading' || !coreData
        ? { status: 'loading' }
        : {
            status: 'ready',
            rows: missingStudents(candidates).map(({ student, classGroupIds, missedCount }) => ({
              id: student.id,
              name: student.name,
              classGroupNames: classGroupIds.flatMap((id) => groupNames.get(id) ?? []),
              missedCount,
            })),
          };
  const streaks =
    coreData && history.status === 'ready'
      ? topStreaks(
          candidates.map(({ id, name, history: entries }) => ({ id, name, history: entries })),
        )
      : null;

  // Primeiros passos (owner e admin; o coach não cria turma nem aluno): só com os três sabidos.
  const firstSteps =
    coreData && history.status === 'ready' && canAddStudents
      ? {
          hasClassGroup: coreData.hasAnyClassGroup,
          hasStudent: coreData.students.length > 0,
          hasAttendance: history.data.some((item) => item.history.length > 0),
        }
      : null;

  let summary: ReactNode = null;
  if (coreData && sessionsToday) {
    const active = sessionsToday.filter((session) => !session.cancelled);
    const cards = [
      <ActiveStudentsCard
        key="students"
        count={coreData.students.length}
        newThisMonth={
          coreData.students.filter((student) => isNewThisMonth(student.createdAt, timezone, today))
            .length
        }
      />,
      <WeekPresenceCard
        key="week"
        week={weekPresence(coreData.weekSessions, today)}
        today={today}
      />,
      // Com financeiro (demonstração ou real), os dois de dinheiro; sem, chamadas e sumidos.
      // O coach não vê financeiro, nem o de demonstração (docs/arquitetura.md, papéis).
      ...(finance && school && permissions.viewFinance
        ? [
            <ReceivedCard key="received" finance={finance} />,
            <OverdueCard
              key="overdue"
              finance={finance}
              schoolName={school.name}
              loadContacts={loadContacts}
              {...(linkFor ? { linkFor } : {})}
            />,
          ]
        : [
            <TodayAttendanceCard
              key="attendance"
              done={active.filter((session) => session.total > 0).length}
              total={active.length}
            />,
            <MissingCountCard
              key="missing"
              count={missing.status === 'ready' ? missing.rows.length : null}
            />,
          ]),
    ];
    summary = twoColumns ? (
      <View style={[styles.row, styles.stretch, { gap: columnGap }]}>{cards}</View>
    ) : (
      // Celular e tela larga estreita (ex.: 768 com o menu lateral, uns 420 px de conteúdo): o
      // carrossel com encaixe, na ordem do desenho. Lado a lado, os valores em dinheiro cortariam.
      <SummaryCarousel>{cards}</SummaryCarousel>
    );
  }

  const studentCounts = new Map<string, number>();
  for (const student of coreData?.students ?? []) {
    for (const id of student.classGroupIds) studentCounts.set(id, (studentCounts.get(id) ?? 0) + 1);
  }

  /** "Ver semana": rola até os treinos da semana. */
  function seeWeek() {
    const target = weekRef.current;
    const scroll = scrollRef.current;
    if (!target) return;
    if (Platform.OS === 'web') {
      // Na web, o ref é o elemento: o navegador acha a rolagem certa.
      const node = target as unknown as {
        scrollIntoView?: (options: object) => void;
        setAttribute?: (name: string, value: string) => void;
        focus?: (options: object) => void;
      };
      node.scrollIntoView?.({ behavior: reducedMotion ? 'auto' : 'smooth', block: 'start' });
      // O foco do teclado vai junto: o próximo Tab já está nos treinos da semana.
      node.setAttribute?.('tabindex', '-1');
      node.focus?.({ preventScroll: true });
      return;
    }
    const inner = scroll?.getInnerViewRef();
    if (!scroll || !inner) return;
    target.measureLayout(
      inner,
      (_x, y) => scroll.scrollTo({ y, animated: !reducedMotion }),
      () => undefined,
    );
  }

  const missingCard = school ? (
    <MissingStudentsCard
      state={missing}
      schoolName={school.name}
      canMessage={canMessage}
      onRetry={retryHistory}
      loadContacts={loadContacts}
    />
  ) : null;

  return (
    <Screen
      width="page"
      overlap
      scrollRef={scrollRef}
      top={
        <FrameHeader
          back={false}
          search
          overlap
          eyebrow={formatHomeDate(today)}
          eyebrowAccessibilityLabel={formatSessionDateLong(today)}
          eyebrowCaps
          title={greeting(timezone, at)}
          subtitle={sessionsToday ? homeSubtitle(sessionsToday) : undefined}
          actions={actions}
        />
      }
    >
      {core.status === 'error' ? (
        <>
          <FormMessage message={core.message} tone="error" />
          <Button
            label="Tentar de novo"
            accessibilityLabel="Tentar carregar o início de novo"
            variant="secondary"
            onPress={retryCore}
          />
        </>
      ) : core.status === 'loading' ? (
        <Card>
          <Skeleton accessibilityLabel="Carregando o início" />
        </Card>
      ) : null}
      {firstSteps && firstStepsDone(firstSteps) < 3 ? <FirstStepsCard steps={firstSteps} /> : null}
      {summary}
      {sessionsToday ? (
        <View
          testID="home-columns"
          onLayout={(event) => setContentWidth(event.nativeEvent.layout.width)}
          style={[twoColumns && styles.row, { gap: columnGap }]}
        >
          <View style={[twoColumns && styles.main, { gap: columnGap }]}>
            <TodaySessionsCard
              sessions={sessionsToday}
              today={today}
              studentCounts={studentCounts}
              onSeeWeek={seeWeek}
            />
            <WeekScheduleCard
              ref={weekRef}
              state={
                coreData ? { status: 'ready', groups: coreData.groups } : { status: 'loading' }
              }
              timezone={timezone}
              at={at}
              studentCounts={studentCounts}
              canCreate={permissions.manageClassGroups}
            />
          </View>
          <View style={[twoColumns && styles.side, { gap: columnGap }]}>
            {missingCard}
            <TopStreaksCard streaks={streaks} />
          </View>
        </View>
      ) : null}
      {/* Na web larga, "Meus dados" e sair ficam no cartão da escola, no rodapé do menu, e a
          Equipe no menu lateral. No celular, a Equipe saiu da barra de baixo para dar lugar ao
          Financeiro e fica aqui, com "Meus dados" (só o dono gerencia a equipe). */}
      {wide ? null : (
        <Button
          label="Comunicados"
          variant="secondary"
          onPress={() => router.push('/comunicados')}
        />
      )}
      {wide || !permissions.manageTeam ? null : (
        <Button label="Equipe" variant="secondary" onPress={() => router.push('/equipe')} />
      )}
      {wide || !permissions.editSchool ? null : (
        <Button
          label="Configurações"
          variant="secondary"
          onPress={() => router.push('/configuracoes')}
        />
      )}
      {wide ? null : (
        <Button label="Meus dados" variant="secondary" onPress={() => router.push('/meus-dados')} />
      )}
      {wide ? null : <Button label="Sair" variant="secondary" onPress={onSignOut} />}
      {/* Só para quem desenvolve: na demonstração aos donos, fica de fora (o endereço continua). */}
      {__DEV__ && !isDemoMode() ? (
        <Button
          label="Catálogo de componentes"
          variant="secondary"
          onPress={() => router.push('/dev/componentes')}
        />
      ) : null}
    </Screen>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: 'row', alignItems: 'flex-start' },
  stretch: { alignItems: 'stretch' },
  main: { flex: 3 },
  side: { flex: 2 },
});
