import { Redirect } from 'expo-router';
import {
  CalendarCheck,
  Check,
  Clock,
  FlaskConical,
  House,
  Plus,
  Settings,
  Users,
  Wallet,
} from 'lucide-react-native';
import { useState, type ReactNode } from 'react';
import { StyleSheet, View } from 'react-native';
import type { AttendanceStatus } from '@futfuture/shared';
import { AttendanceRow } from '../../attendance/AttendanceRow';
import {
  AttendanceChip,
  Avatar,
  Button,
  Card,
  ChoiceList,
  ConfirmCard,
  DayPicker,
  Dialog,
  EmptyState,
  FieldLines,
  FilterChips,
  FilterField,
  FrameHeader,
  ListRow,
  Money,
  NotificationsButton,
  ProgressBar,
  Screen,
  Skeleton,
  SearchField,
  StatusChip,
  StreakBadge,
  TabBar,
  Tag,
  Text,
  TextField,
  TextLink,
  TimeField,
  type InvoiceStatus,
  type TabBarItem,
} from '../../components';
import { SchoolThemeProvider, ThemeProvider, useTheme, type ColorScheme } from '../../theme';
import { sampleSchoolColors } from '../../theme/devSamples';

// Catálogo dos componentes-base nos dois temas. Só existe em desenvolvimento.
export default function ComponentCatalogRoute() {
  if (!__DEV__) {
    return <Redirect href="/" />;
  }
  return <ComponentCatalog />;
}

// Largura de um celular pequeno: na web larga as duas colunas ficam lado a lado; no celular, uma embaixo da outra.
const COLUMN_MIN_WIDTH = 320;

const statuses: InvoiceStatus[] = ['paid', 'paid_manual', 'pending', 'overdue', 'cancelled'];

const attendanceStatuses: AttendanceStatus[] = ['present', 'absent', 'excused'];

const sampleGroups = [
  { value: 'sub9', title: 'Sub-9 manhã', detail: 'Ter e Qui, 8h às 9h' },
  { value: 'sub13', title: 'Sub-13 noite', detail: 'Seg, Qua e Sex, 18h30 às 20h' },
];

const sampleFilters = [
  { value: 'all', label: 'Todas' },
  { value: 'sub9', label: 'Sub-9 manhã' },
  { value: 'sub13', label: 'Sub-13 noite' },
  { value: 'none', label: 'Sem turma' },
];

const tabs: TabBarItem[] = [
  { key: 'inicio', label: 'Início', Icon: House },
  { key: 'alunos', label: 'Alunos', Icon: Users },
  { key: 'chamada', label: 'Chamada', Icon: CalendarCheck },
  { key: 'financeiro', label: 'Financeiro', Icon: Wallet },
  { key: 'ajustes', label: 'Ajustes', Icon: Settings },
];

function ComponentCatalog() {
  const theme = useTheme();
  return (
    <Screen>
      <Text variant="title" accessibilityRole="header">
        Componentes
      </Text>
      <View style={[styles.columns, { gap: theme.space[4] }]}>
        {(['light', 'dark'] as const).map((scheme) => (
          <ThemeProvider key={scheme} scheme={scheme}>
            <ThemeColumn scheme={scheme} />
          </ThemeProvider>
        ))}
      </View>
    </Screen>
  );
}

function ThemeColumn({ scheme }: { scheme: ColorScheme }) {
  const theme = useTheme();
  const [activeTab, setActiveTab] = useState('inicio');
  const [name, setName] = useState('');
  const [days, setDays] = useState<number[]>([1, 3]);
  const [group, setGroup] = useState<string | null>('sub9');
  const [filter, setFilter] = useState('all');
  const [filterText, setFilterText] = useState('');
  const [attendance, setAttendance] = useState<AttendanceStatus>('present');
  const [dialogOpen, setDialogOpen] = useState(false);
  const [startTime, setStartTime] = useState('18:10');

  return (
    <View
      style={[
        styles.column,
        {
          backgroundColor: theme.colors.surface,
          borderRadius: theme.radius.lg,
          padding: theme.space[4],
          gap: theme.space[6],
        },
      ]}
    >
      <Text variant="heading" accessibilityRole="header">
        {scheme === 'light' ? 'Tema claro' : 'Tema escuro'}
      </Text>

      <Section title="Tipografia">
        <Text variant="titleXl">Bom dia</Text>
        <Text variant="displayXl">44</Text>
        <Text variant="displayLg">12 treinos</Text>
        <Text variant="displayMd">R$ 150</Text>
        <Text variant="title">Título da tela</Text>
        <Text variant="heading">Título de cartão</Text>
        <Text>Texto corrido em body, nunca abaixo de 16.</Text>
        <Text variant="bodyStrong">Nome em lista</Text>
        <Text variant="label">Rótulo de campo</Text>
        <Text variant="caption" color="inkMuted">
          sexta, 18h
        </Text>
        <Text variant="micro" color="inkMuted">
          Rótulo da navegação
        </Text>
      </Section>

      <Section title="Botões">
        <Button label="Cobrar" onPress={() => undefined} />
        <Button label="Ver alunos" variant="secondary" onPress={() => undefined} />
        <Button label="Cobrar" disabled onPress={() => undefined} />
        <Button label="Cobrar" loading onPress={() => undefined} />
      </Section>

      <Section title="Status de cobrança">
        <View style={[styles.wrap, { gap: theme.space[2] }]}>
          {statuses.map((status) => (
            <StatusChip key={status} status={status} />
          ))}
        </View>
      </Section>

      <Section title="Chamada">
        <View style={[styles.wrap, { gap: theme.space[2] }]}>
          {attendanceStatuses.map((status) => (
            <AttendanceChip key={status} status={status} />
          ))}
        </View>
        <AttendanceRow
          name="Arthur Lima Teste"
          status={attendance}
          onChange={setAttendance}
          streak={12}
        />
        <StreakBadge count={1} />
      </Section>

      <Section title="Sobre o topo escuro">
        <View
          style={{
            backgroundColor: theme.colors.frame,
            borderRadius: theme.radius.lg,
            padding: theme.space[4],
            gap: theme.space[3],
            overflow: 'hidden',
          }}
        >
          <FieldLines animate />
          <View style={[styles.wrap, { gap: theme.space[2], alignItems: 'center' }]}>
            <View style={{ flexGrow: 1 }}>
              <SearchField shortcutHint />
            </View>
            <NotificationsButton />
          </View>
          <View style={[styles.wrap, { gap: theme.space[2] }]}>
            <Button
              label="Novo aluno"
              Icon={Plus}
              variant="ghostOnFrame"
              onPress={() => undefined}
            />
            <Button
              label="Fazer chamada"
              Icon={CalendarCheck}
              variant="primaryOnFrame"
              onPress={() => undefined}
            />
          </View>
          <ProgressBar value={0.75} tone="frame" />
        </View>
      </Section>

      <Section title="Selos e links">
        <View style={[styles.wrap, { gap: theme.space[2] }]}>
          <Tag label="42 pagos" tone="success" Icon={Check} />
          <Tag label="8 pendentes" tone="warning" Icon={Clock} />
          <Tag label="Agora" tone="live" />
          <Tag label="Mais tarde" />
          <Tag label="Demonstração" Icon={FlaskConical} />
        </View>
        <TextLink label="Ver semana" onPress={() => undefined} />
        <TextLink label="Cobrar pelo WhatsApp" color="danger" chevron onPress={() => undefined} />
        <ProgressBar value={0.78} tone="success" />
      </Section>

      <Section title="Filtrar por nome">
        <FilterField value={filterText} onChangeText={setFilterText} />
      </Section>

      <Section title="Vazio e carregando">
        <EmptyState
          Icon={Users}
          message="Nenhum aluno ainda. Cadastre o primeiro com o botão Novo aluno."
        />
        <Skeleton accessibilityLabel="Carregando os alunos" rows={2} />
      </Section>

      <Section title="Iniciais e progresso">
        <View style={[styles.wrap, { gap: theme.space[2] }]}>
          <Avatar name="Arthur Lima Teste" />
          <Avatar name="Bola de Ouro" tone="solid" />
        </View>
        <ProgressBar value={0.6} />
      </Section>

      <Section title="Topo da direção A">
        <FrameHeader
          eyebrow="Chamada · Ter, 3 nov"
          title="Sub-9 manhã"
          subtitle="8h às 9h"
          score={{ value: 11, total: 12, accessibilityLabel: '11 de 12 presentes' }}
          note="Todos começam presentes. Toque em quem faltou."
        />
      </Section>

      <Section title="Cartão e lista">
        <Card>
          <Text variant="heading">Sub-11 · terça e quinta</Text>
          <View>
            <ListRow
              title="Ana Souza Teste"
              detail="Vence 10 de novembro"
              right={<StatusChip status="paid" />}
            />
            <ListRow
              title="Bruno Lima Teste"
              detail="Vence 10 de novembro"
              right={<StatusChip status="pending" />}
            />
            <ListRow
              title="Caio Rocha Teste"
              detail="Venceu 5 de novembro"
              right={<Money cents={15000} />}
              divider={false}
            />
          </View>
        </Card>
      </Section>

      <Section title="Linha tocável">
        <Card>
          <ListRow
            title="Sub-9 manhã"
            detail="Ter e Qui, 8h às 9h · Sub-9"
            onPress={() => undefined}
          />
          <ListRow title="Arquivadas (2)" divider={false} onPress={() => undefined} />
        </Card>
      </Section>

      <Section title="Dias da semana">
        <DayPicker label="Dias de treino" value={days} onChange={setDays} />
        <DayPicker
          label="Dias de treino"
          value={[]}
          onChange={() => undefined}
          error="Escolha pelo menos um dia de treino."
        />
      </Section>

      <Section title="Escolha de uma opção">
        <ChoiceList label="Turma" options={sampleGroups} value={group} onChange={setGroup} />
        <ChoiceList
          label="Turma"
          options={sampleGroups}
          value={null}
          onChange={() => undefined}
          error="Escolha a turma do aluno."
        />
      </Section>

      <Section title="Filtro">
        <FilterChips
          label="Filtrar por turma"
          options={sampleFilters}
          value={filter}
          onChange={setFilter}
        />
      </Section>

      <Section title="Confirmação">
        <ConfirmCard
          title="Arquivar a turma?"
          message="Esta turma tem 12 alunos. Mova os alunos antes ou arquive mesmo assim?"
          actions={[
            { label: 'Ver os alunos da turma', onPress: () => undefined },
            { label: 'Arquivar mesmo assim', onPress: () => undefined },
            { label: 'Cancelar', onPress: () => undefined },
          ]}
        />
      </Section>

      <Section title="Janela">
        <Button label="Abrir janela" variant="secondary" onPress={() => setDialogOpen(true)} />
        <Dialog
          visible={dialogOpen}
          onClose={() => setDialogOpen(false)}
          title="Sumidos dos treinos"
        >
          {Array.from({ length: 12 }, (_, i) => (
            <Text key={i}>Linha {i + 1}: só o corpo rola; título e Fechar ficam no alto.</Text>
          ))}
        </Dialog>
      </Section>

      <Section title="Campos">
        <TextField
          label="Nome do aluno"
          value={name}
          onChangeText={setName}
          placeholder="Ex.: Ana Souza"
        />
        <TextField
          label="Senha"
          secureTextEntry
          hint="Use pelo menos 8 caracteres, com letras e números."
        />
        <TextField
          label="Telefone do responsável"
          defaultValue="1299"
          keyboardType="phone-pad"
          error="Esse telefone está incompleto. Confira o DDD e tente de novo."
        />
        <TimeField label="Começa" value={startTime} onChange={setStartTime} hint="Ex.: 18:00" />
        <TimeField
          label="Termina"
          value="17:00"
          onChange={() => undefined}
          error="O fim precisa ser depois do início, ex.: 18:00 às 19:00."
        />
      </Section>

      <Section title="Dinheiro">
        <Text variant="caption" color="inkMuted">
          Recebido em novembro
        </Text>
        <Money cents={1250000} variant="displayXl" />
        <Money cents={15000} />
      </Section>

      <Section title="Barra de navegação">
        <TabBar items={tabs} activeKey={activeTab} onChange={setActiveTab} />
      </Section>

      <Section title="Cor da escola (telas do responsável)">
        {(['light', 'dark'] as const).map((sample) => (
          <SchoolThemeProvider key={sample} schoolColor={sampleSchoolColors[sample]}>
            <SchoolSample />
          </SchoolThemeProvider>
        ))}
      </Section>
    </View>
  );
}

function SchoolSample() {
  const theme = useTheme();
  return (
    <Card>
      <Text variant="caption" color="inkMuted">
        {`Escola com a cor ${theme.colors.school}`}
      </Text>
      <Money cents={15000} variant="displayLg" />
      <Button label="Pagar com Pix" onPress={() => undefined} />
    </Card>
  );
}

function Section({ title, children }: { title: string; children: ReactNode }) {
  const theme = useTheme();
  return (
    <View style={{ gap: theme.space[3] }}>
      <Text variant="label" color="inkMuted">
        {title}
      </Text>
      {children}
    </View>
  );
}

const styles = StyleSheet.create({
  columns: { flexDirection: 'row', flexWrap: 'wrap' },
  column: { flexGrow: 1, flexBasis: COLUMN_MIN_WIDTH },
  wrap: { flexDirection: 'row', flexWrap: 'wrap' },
});
