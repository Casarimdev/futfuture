import {
  classGroupCountLabel,
  formatDayMonth,
  formatHour,
  formatStudentCount,
  gapLabel,
  hourRange,
  schoolTime,
  schoolToday,
  timelineOffset,
  timelineSegments,
  timeToMinutes,
  weekRangeLabel,
  weekSchedule,
  type PlacedBlock,
  type ScheduleDay,
  type TimelineSegment,
} from '@futfuture/shared';
import { useRouter } from 'expo-router';
import { CalendarX, Plus } from 'lucide-react-native';
import { forwardRef, useEffect, useRef, useState, type ComponentRef } from 'react';
import { Platform, Pressable, StyleSheet, View, type TextStyle } from 'react-native';
import { FormMessage } from '../auth/FormMessage';
import type { ClassGroup } from '../classGroups/api';
import { Button, Card, EmptyState, Skeleton, Text } from '../components';
import { now } from '../lib/clock';
import { focusRing, useFocusVisible, useTheme, webTransition, type Theme } from '../theme';

export type WeekScheduleState =
  | { status: 'loading' }
  | { status: 'error'; message: string; onRetry: () => void }
  | { status: 'ready'; groups: readonly ClassGroup[] };

interface WeekScheduleCardProps {
  state: WeekScheduleState;
  /** Fuso da escola: "hoje" e a linha da hora atual saem dele, nunca do aparelho. */
  timezone: string;
  /** Agora, como o início recebeu; o cartão segue o relógio a cada minuto. */
  at: Date;
  /** Alunos com matrícula aberta em cada turma. */
  studentCounts: ReadonlyMap<string, number>;
  /** Dono e administrador: "Nova turma" no vazio. O treinador não cria turma. */
  canCreate: boolean;
}

const MINUTE = 60_000;

/** O relógio do cartão: começa em `at` e anda a cada minuto (linha da hora atual). */
function useMinuteClock(at: Date): Date {
  // O tique vale só para o `at` em que nasceu: se o início manda outro `at`, volta a ele.
  const [tick, setTick] = useState<{ base: Date; value: Date } | null>(null);
  useEffect(() => {
    const id = setInterval(() => setTick({ base: at, value: now() }), MINUTE);
    return () => clearInterval(id);
  }, [at]);
  return tick && tick.base === at ? tick.value : at;
}

/**
 * Treinos da semana (tarefa 30): a semana de segunda a domingo como agenda. Com largura para a
 * semana toda (cada faixa com `size-calendar-lane-min`), 7 colunas; senão, um dia por vez com o
 * seletor de dia. Horas vazias seguidas viram uma faixa compacta. Todo bloco abre a turma.
 */
export const WeekScheduleCard = forwardRef<ComponentRef<typeof View>, WeekScheduleCardProps>(
  function WeekScheduleCard({ state, timezone, at, studentCounts, canCreate }, ref) {
    const theme = useTheme();
    const router = useRouter();
    const clock = useMinuteClock(at);
    const today = schoolToday(timezone, clock);
    const time = schoolTime(timezone, clock);
    const [width, setWidth] = useState<number | null>(null);
    const groups = state.status === 'ready' ? state.groups.filter((group) => group.active) : [];
    const week = weekSchedule(groups, today);

    let body;
    if (state.status === 'loading') {
      body = <Skeleton accessibilityLabel="Carregando os treinos da semana" rows={4} />;
    } else if (state.status === 'error') {
      body = (
        <View style={{ gap: theme.space[3] }}>
          <FormMessage message={state.message} tone="error" />
          <Button
            label="Tentar de novo"
            accessibilityLabel="Tentar carregar os treinos da semana de novo"
            variant="secondary"
            onPress={state.onRetry}
          />
        </View>
      );
    } else if (groups.length === 0) {
      body = (
        <EmptyState Icon={CalendarX} message="Nenhuma turma ainda." testID="week-empty">
          {canCreate ? (
            <View style={styles.start}>
              <Button
                label="Nova turma"
                Icon={Plus}
                variant="secondary"
                onPress={() => router.push('/turmas/nova')}
              />
            </View>
          ) : null}
        </EmptyState>
      );
    } else if (width !== null) {
      const open = (id: string) => router.push({ pathname: '/turmas/[id]', params: { id } });
      const lanes = week.reduce((sum, day) => sum + Math.max(1, laneCount(day.blocks)), 0);
      const fitsWeek = (width - theme.size.calendarGutter) / lanes >= theme.size.calendarLaneMin;
      body = fitsWeek ? (
        <WeekGrid week={week} time={time} counts={studentCounts} onOpen={open} />
      ) : (
        <DayView week={week} time={time} counts={studentCounts} onOpen={open} />
      );
    }

    return (
      <Card hoverable={false} testID="week-schedule">
        <View ref={ref} style={{ gap: theme.space[1] }}>
          <Text variant="heading" accessibilityRole="header">
            Treinos da semana
          </Text>
          {state.status === 'ready' && groups.length > 0 ? (
            <Text variant="caption" color="inkMuted">
              {`${classGroupCountLabel(groups.length)} · ${weekRangeLabel(today)}`}
            </Text>
          ) : null}
        </View>
        <View testID="week-body" onLayout={(event) => setWidth(event.nativeEvent.layout.width)}>
          {body}
        </View>
      </Card>
    );
  },
);

function laneCount(blocks: readonly PlacedBlock[]): number {
  return blocks.reduce((max, block) => Math.max(max, block.lanes), 0);
}

interface ViewProps {
  week: ScheduleDay<ClassGroup>[];
  /** Hora agora no fuso da escola ("HH:MM:SS"). */
  time: string;
  counts: ReadonlyMap<string, number>;
  onOpen: (id: string) => void;
}

type Variant = keyof Theme['typography'];

function lineHeightOf(theme: Theme, variant: Variant): number {
  const style = theme.typography[variant].style;
  return style.lineHeight ?? style.fontSize ?? 0;
}

/** Altura da faixa compacta das horas vazias: uma linha de `caption` com respiro. */
function gapHeight(theme: Theme): number {
  return lineHeightOf(theme, 'caption') + 2 * theme.space[2];
}

// ---------------------------------------------------------------------------
// Semana inteira (7 colunas)
// ---------------------------------------------------------------------------

function WeekGrid({ week, time, counts, onOpen }: ViewProps) {
  const theme = useTheme();
  const all = week.flatMap((day) => day.blocks.map((block) => block.group));
  const range = hourRange(all);
  if (!range) return null;
  const segments = timelineSegments(range, all);
  return (
    <View style={styles.row} testID="week-grid">
      <View style={{ width: theme.size.calendarGutter }}>
        <View style={{ height: theme.size.touch }} />
        <HourLabels segments={segments} />
      </View>
      <View style={styles.fill}>
        <View style={styles.row}>
          {week.map((day) => (
            <View
              key={day.date}
              style={{ flex: Math.max(1, laneCount(day.blocks)), height: theme.size.touch }}
            >
              <DayHeader day={day} />
            </View>
          ))}
        </View>
        <View>
          <Timeline segments={segments} />
          <View style={[StyleSheet.absoluteFill, styles.row]}>
            {week.map((day) => (
              <View
                key={day.date}
                style={{
                  flex: Math.max(1, laneCount(day.blocks)),
                  borderLeftWidth: theme.line.border,
                  borderLeftColor: theme.colors.border,
                }}
                testID={`week-day-${day.date}`}
              >
                <DayColumn
                  day={day}
                  segments={segments}
                  time={time}
                  counts={counts}
                  onOpen={onOpen}
                  compact
                />
              </View>
            ))}
          </View>
        </View>
      </View>
    </View>
  );
}

function DayHeader({ day }: { day: ScheduleDay }) {
  const theme = useTheme();
  const number = String(Number(day.date.slice(8)));
  return (
    <View
      accessible
      accessibilityRole="header"
      accessibilityLabel={`${day.weekday.long}, ${formatDayMonth(day.date)}${day.isToday ? ', hoje' : ''}`}
      style={[styles.center, { gap: 0 }]}
    >
      <Text variant="micro" color={day.isToday ? 'brand' : 'inkMuted'}>
        {day.weekday.short}
      </Text>
      <View
        testID={day.isToday ? 'week-today' : undefined}
        style={[
          styles.center,
          {
            minWidth: theme.space[6],
            paddingHorizontal: theme.space[1],
            borderRadius: theme.radius.pill,
            backgroundColor: day.isToday ? theme.colors.brand : undefined,
          },
        ]}
      >
        <Text variant="label" color={day.isToday ? 'onBrand' : 'ink'} tabular>
          {number}
        </Text>
      </View>
    </View>
  );
}

// ---------------------------------------------------------------------------
// Um dia por vez (celular e coluna estreita)
// ---------------------------------------------------------------------------

function DayView({ week, time, counts, onOpen }: ViewProps) {
  const theme = useTheme();
  const todayIndex = week.findIndex((day) => day.isToday);
  const [selected, setSelected] = useState(Math.max(0, todayIndex));
  const day = week[selected] ?? week[0]!;
  const groups = day.blocks.map((block) => block.group);
  const range = hourRange(groups);
  const segments = range ? timelineSegments(range, groups) : [];
  return (
    <View style={{ gap: theme.space[4] }} testID="week-day-view">
      <DayTabs week={week} selected={selected} onSelect={setSelected} />
      {range ? (
        <View style={styles.row}>
          <View style={{ width: theme.size.calendarGutter }}>
            <HourLabels segments={segments} />
          </View>
          <View style={styles.fill} testID={`week-day-${day.date}`}>
            <Timeline segments={segments} />
            <View style={StyleSheet.absoluteFill}>
              <DayColumn
                day={day}
                segments={segments}
                time={time}
                counts={counts}
                onOpen={onOpen}
                compact={false}
              />
            </View>
          </View>
        </View>
      ) : (
        <EmptyState Icon={CalendarX} message={`Nenhum treino na ${day.weekday.long}.`} />
      )}
    </View>
  );
}

function DayTabs({
  week,
  selected,
  onSelect,
}: {
  week: ScheduleDay[];
  selected: number;
  onSelect: (index: number) => void;
}) {
  const theme = useTheme();
  return (
    <View accessibilityRole="tablist" style={styles.row} testID="week-tabs">
      {week.map((day, index) => (
        <DayTab
          key={day.date}
          day={day}
          selected={index === selected}
          onPress={() => onSelect(index)}
          first={index === 0}
          last={index === week.length - 1}
          theme={theme}
        />
      ))}
    </View>
  );
}

function DayTab({
  day,
  selected,
  onPress,
  first,
  last,
  theme,
}: {
  day: ScheduleDay;
  selected: boolean;
  onPress: () => void;
  first: boolean;
  last: boolean;
  theme: Theme;
}) {
  const { focusVisible, onFocus, onBlur } = useFocusVisible();
  const color = selected ? 'onBrand' : day.isToday ? 'brand' : 'ink';
  return (
    <Pressable
      accessibilityRole="tab"
      accessibilityState={{ selected }}
      accessibilityLabel={`${day.weekday.long}, ${formatDayMonth(day.date)}${day.isToday ? ', hoje' : ''}`}
      onPress={onPress}
      onFocus={onFocus}
      onBlur={onBlur}
      testID={`week-tab-${day.date}`}
      style={[
        styles.fill,
        styles.center,
        {
          minHeight: theme.size.touch,
          paddingVertical: theme.space[1],
          backgroundColor: selected ? theme.colors.brand : theme.colors.surfaceRaised,
          // Hoje: borda de 2px em brand. As outras: a borda fina de controle.
          borderWidth: day.isToday ? theme.line.focus : theme.line.border,
          borderColor: day.isToday ? theme.colors.brand : theme.colors.borderStrong,
          marginLeft: first ? 0 : -theme.line.border,
          zIndex: day.isToday || selected ? 1 : 0,
          borderTopLeftRadius: first ? theme.radius.md : 0,
          borderBottomLeftRadius: first ? theme.radius.md : 0,
          borderTopRightRadius: last ? theme.radius.md : 0,
          borderBottomRightRadius: last ? theme.radius.md : 0,
        },
        focusRing(theme, focusVisible),
      ]}
    >
      <Text variant={selected ? 'label' : 'caption'} color={color} bold={selected}>
        {day.weekday.short}
      </Text>
      <Text variant="micro" color={color}>
        {day.isToday ? 'Hoje' : String(Number(day.date.slice(8)))}
      </Text>
    </Pressable>
  );
}

// ---------------------------------------------------------------------------
// Linha do tempo: fundo (linhas e faixas compactas), rótulos de hora e blocos
// ---------------------------------------------------------------------------

/** Fundo da linha do tempo: linha `border` a cada hora cheia e as faixas de horas vazias. */
function Timeline({ segments }: { segments: readonly TimelineSegment[] }) {
  const theme = useTheme();
  const hour = theme.size.calendarHour;
  return (
    <View
      importantForAccessibility="no-hide-descendants"
      accessibilityElementsHidden
      style={{
        borderTopWidth: theme.line.border,
        borderTopColor: theme.colors.border,
      }}
    >
      {segments.map((segment) =>
        segment.kind === 'gap' ? (
          <View
            key={`gap-${segment.fromHour}`}
            testID="week-gap"
            style={{
              height: gapHeight(theme) - theme.line.border,
              justifyContent: 'center',
              paddingHorizontal: theme.space[2],
              backgroundColor: theme.colors.surface,
              borderBottomWidth: theme.line.border,
              borderBottomColor: theme.colors.border,
            }}
          >
            <Text variant="caption" color="inkMuted" numberOfLines={1}>
              {gapLabel(segment)}
            </Text>
          </View>
        ) : (
          Array.from({ length: segment.toHour - segment.fromHour }, (_, index) => (
            <View
              key={`h-${segment.fromHour + index}`}
              style={{
                height: hour - theme.line.border,
                borderBottomWidth: theme.line.border,
                borderBottomColor: theme.colors.border,
              }}
            />
          ))
        ),
      )}
    </View>
  );
}

/** Coluna dos rótulos ("8h", na linha de cada hora cheia). Na faixa compacta, nada: a frase está na faixa. */
function HourLabels({ segments }: { segments: readonly TimelineSegment[] }) {
  const theme = useTheme();
  const hour = theme.size.calendarHour;
  const caption = lineHeightOf(theme, 'caption');
  const rows: { hour: number; top: number }[] = [];
  let top = 0;
  for (const segment of segments) {
    if (segment.kind === 'gap') {
      top += gapHeight(theme);
      continue;
    }
    for (let h = segment.fromHour; h < segment.toHour; h += 1) {
      rows.push({ hour: h, top });
      top += hour;
    }
  }
  return (
    <View
      style={{ height: top }}
      importantForAccessibility="no-hide-descendants"
      accessibilityElementsHidden
    >
      {rows.map((row) => (
        <Text
          key={row.hour}
          variant="caption"
          color="inkMuted"
          tabular
          // Centrado na linha da hora; o primeiro não sobe para fora da grade.
          style={[styles.hourLabel, { top: Math.max(0, row.top - caption / 2) }]}
        >
          {formatHour(`${row.hour}:00`)}
        </Text>
      ))}
    </View>
  );
}

function DayColumn({
  day,
  segments,
  time,
  counts,
  onOpen,
  compact,
}: {
  day: ScheduleDay<ClassGroup>;
  segments: readonly TimelineSegment[];
  time: string;
  counts: ReadonlyMap<string, number>;
  onOpen: (id: string) => void;
  /** Semana inteira: coluna estreita, nome em `micro`. Um dia só: nome em `label`. */
  compact: boolean;
}) {
  const theme = useTheme();
  const hour = theme.size.calendarHour;
  const gap = gapHeight(theme);
  const nowTop = day.isToday ? timelineOffset(segments, time, hour, gap) : null;
  return (
    <View style={styles.fill}>
      {day.blocks.map((block) => {
        const top = timelineOffset(segments, block.group.start_time, hour, gap) ?? 0;
        const bottom = timelineOffset(segments, block.group.end_time, hour, gap) ?? top;
        return (
          <ScheduleBlock
            key={block.group.id}
            block={block}
            day={day}
            top={top}
            height={bottom - top}
            count={counts.get(block.group.id) ?? 0}
            onOpen={onOpen}
            compact={compact}
          />
        );
      })}
      {nowTop !== null ? (
        <View
          testID="week-now"
          pointerEvents="none"
          importantForAccessibility="no-hide-descendants"
          accessibilityElementsHidden
          style={[
            styles.now,
            {
              top: nowTop - theme.line.focus / 2,
              height: theme.line.focus,
              backgroundColor: theme.colors.brand,
            },
          ]}
        >
          <View
            style={{
              width: theme.space[2],
              height: theme.space[2],
              borderRadius: theme.radius.pill,
              backgroundColor: theme.colors.brand,
              marginTop: -(theme.space[2] - theme.line.focus) / 2,
              marginLeft: -theme.space[1],
            }}
          />
        </View>
      ) : null}
    </View>
  );
}

// Na web, o nome quebra só entre palavras: a palavra que não cabe é cortada, nunca partida letra a
// letra (o padrão do react-native-web é `overflow-wrap: break-word`).
const WORD_WRAP = (Platform.OS === 'web'
  ? { wordBreak: 'normal', overflowWrap: 'normal', overflow: 'hidden' }
  : {}) as unknown as TextStyle; // propriedades só do CSS, fora do tipo do React Native

/** Dica com o nome inteiro ao passar o mouse (atributo `title` da web). */
function useWebTitle(text: string) {
  const ref = useRef<ComponentRef<typeof Pressable>>(null);
  useEffect(() => {
    if (Platform.OS !== 'web') return;
    const node = ref.current as unknown as { title?: string } | null; // na web, o ref é o elemento
    if (node) node.title = text;
  }, [text]);
  return ref;
}

function ScheduleBlock({
  block,
  day,
  top,
  height,
  count,
  onOpen,
  compact,
}: {
  block: PlacedBlock<ClassGroup>;
  day: ScheduleDay;
  top: number;
  height: number;
  count: number;
  onOpen: (id: string) => void;
  compact: boolean;
}) {
  const theme = useTheme();
  const [hovered, setHovered] = useState(false);
  const { focusVisible, onFocus, onBlur } = useFocusVisible();
  const { group, lane, lanes } = block;
  const hours = `${formatHour(group.start_time)} às ${formatHour(group.end_time)}`;
  const students = formatStudentCount(count);
  const label = `${group.name}, ${day.weekday.long}, ${hours}, ${students}`;
  const ref = useWebTitle(`${group.name} · ${hours} · ${students}`);

  const minutes = timeToMinutes(group.end_time) - timeToMinutes(group.start_time);
  const nameVariant = compact ? 'micro' : 'label';
  const nameLine = lineHeightOf(theme, nameVariant);
  const detailLine = lineHeightOf(theme, 'caption');
  const pad = theme.space[1];
  // Semana inteira (faixa estreita): o nome vem primeiro e quebra por palavra; o horário (que já
  // está no eixo) entra a partir de 90 min e os alunos a partir de 2 h. Um dia só (faixa larga):
  // horário e alunos numa linha a partir de 45 min.
  const detailLines = compact
    ? minutes >= 120
      ? 2
      : minutes >= 90
        ? 1
        : 0
    : minutes >= 45
      ? 1
      : 0;
  const nameLines = Math.max(
    1,
    Math.floor((height - 2 * pad - detailLines * detailLine) / nameLine),
  );
  const slop = Math.max(0, (theme.size.touch - height) / 2);
  const gutter = theme.line.focus;

  return (
    <Pressable
      ref={ref}
      accessibilityRole="button"
      accessibilityLabel={label}
      accessibilityHint="Abre a turma"
      onPress={() => onOpen(group.id)}
      onHoverIn={() => setHovered(true)}
      onHoverOut={() => setHovered(false)}
      onFocus={onFocus}
      onBlur={onBlur}
      hitSlop={{ top: slop, bottom: slop }}
      testID={`week-block-${day.date}-${group.id}`}
      style={[
        styles.block,
        {
          top: top + theme.line.border,
          height: Math.max(0, height - 2 * theme.line.border),
          left: `${(lane * 100) / lanes}%`,
          width: `${100 / lanes}%`,
          paddingHorizontal: gutter / 2,
        },
      ]}
    >
      {({ pressed }) => (
        <View
          style={[
            styles.fill,
            {
              backgroundColor: theme.colors.brandTint,
              borderLeftWidth: theme.space[1] - theme.line.border,
              borderLeftColor: theme.colors.brand,
              borderRadius: theme.radius.sm,
              paddingVertical: pad,
              paddingHorizontal: pad,
              overflow: 'hidden',
              opacity: pressed ? 0.85 : 1,
              boxShadow: hovered ? theme.shadow.card : undefined,
            },
            webTransition('box-shadow', theme.motion.rowHover),
            focusRing(theme, focusVisible),
          ]}
        >
          <Text variant={nameVariant} numberOfLines={nameLines} style={WORD_WRAP}>
            {group.name}
          </Text>
          {detailLines > 0 ? (
            <Text variant="caption" color="inkMuted" numberOfLines={1} style={WORD_WRAP}>
              {compact
                ? `${formatHour(group.start_time)}–${formatHour(group.end_time)}`
                : `${hours} · ${students}`}
            </Text>
          ) : null}
          {compact && detailLines > 1 ? (
            <Text variant="caption" color="inkMuted" numberOfLines={1} style={WORD_WRAP}>
              {students}
            </Text>
          ) : null}
        </View>
      )}
    </Pressable>
  );
}

const styles = StyleSheet.create({
  fill: { flex: 1 },
  row: { flexDirection: 'row' },
  center: { alignItems: 'center', justifyContent: 'center' },
  start: { alignSelf: 'flex-start' },
  block: { position: 'absolute' },
  now: { position: 'absolute', left: 0, right: 0, flexDirection: 'row' },
  hourLabel: { position: 'absolute', left: 0 },
});
