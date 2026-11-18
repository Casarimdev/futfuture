import {
  addDays,
  addMonths,
  monthStart,
  schoolToday,
  validateTuitionRows,
  sortByName,
  sortTeamMembers,
  weekStart,
  weekdayOf,
  type AttendanceEntry,
  type AttendanceStatus,
  type FinanceInvoice,
  type SchoolExportData,
  type TeamMember,
  GUARDIAN_TERMS_VERSION,
  GUARDIAN_WHATSAPP_CONSENT_VERSION,
  SCHOOL_COLOR_PRESETS,
  type GuardianInvoices,
  type GuardianPage,
} from '@futfuture/shared';
import { Redirect, useLocalSearchParams, useRouter } from 'expo-router';
import { FileSpreadsheet, Pencil, Plus } from 'lucide-react-native';
import { useMemo, useState, type ReactNode } from 'react';
import { Pressable, ScrollView, StyleSheet, View } from 'react-native';
import { AnnouncementDetailView } from '../../announcements/AnnouncementDetailView';
import { AnnouncementsView } from '../../announcements/AnnouncementsView';
import { devAnnouncementGroups, devAnnouncementsApi } from '../../announcements/devAnnouncements';
import { NewAnnouncementView } from '../../announcements/NewAnnouncementView';
import type { StudentAttendance, SessionSummary } from '../../attendance/api';
import { AuthContext, type AuthState, type SchoolSummary } from '../../auth/AuthProvider';
import type { ClassGroup } from '../../classGroups/api';
import { ClassGroupForm } from '../../classGroups/ClassGroupForm';
import { ClassGroupStudents } from '../../classGroups/ClassGroupStudents';
import { Button, ConfirmCard, FrameHeader, Screen, Text } from '../../components';
import { demoFinanceSummary } from '../../finance/demoFinance';
import { downloadExport } from '../../finance/downloadExport';
import { FinanceView, type FinanceViewApi } from '../../finance/FinanceView';
import { InvoiceView, type InvoiceViewApi } from '../../finance/InvoiceView';
import type { NotificationFailure } from '../../finance/api';
import {
  NotificationFailuresView,
  type NotificationFailuresApi,
} from '../../finance/NotificationFailures';
import { AppFrame } from '../../frame/AppFrame';
import { GuardianPageView } from '../../guardianPage/GuardianPageView';
import type { SchoolBrand, SchoolSettingsApi } from '../../settings/api';
import { SchoolSettingsView } from '../../settings/SchoolSettingsView';
import { LayoutModeOverride } from '../../frame/useLayoutMode';
import { HomeView } from '../../home/HomeView';
import { WeekScheduleCard } from '../../home/WeekScheduleCard';
import { now } from '../../lib/clock';
import { SearchContext } from '../../search/searchContext';
import type {
  ActiveStudent,
  OpenInvoice,
  StudentContact,
  StudentListItem,
} from '../../students/api';
import { GuardianPageCard } from '../../students/GuardianPageCard';
import type { GuardianLinkApi } from '../../students/guardianLinkApi';
import { OpenInvoiceList, openInvoicesMessage } from '../../students/OpenInvoiceList';
import { StudentsList } from '../../students/StudentsList';
import type { PendingInvite, SelfMember } from '../../team/api';
import { MyDataView, type MyDataApi } from '../../team/MyDataView';
import { TeamView, type TeamApi } from '../../team/TeamView';
import { useTheme } from '../../theme';
import { TuitionForm } from '../../tuition/TuitionForm';
import { TuitionPreviewStep } from '../../tuition/import/TuitionPreviewStep';
import { TuitionSummary } from '../../tuition/TuitionSummary';
import SearchScreen from '../(app)/busca';

// Telas de verdade com dados FICTÍCIOS, sem login, numa moldura do tamanho do celular (390 × 844)
// ou do computador (1440 × 900), para conferir quebra de linha, sobreposição e texto cortado.
// Só em desenvolvimento; nada aqui lê ou grava no banco.

const SCHOOL: SchoolSummary = {
  id: 'escola-demo',
  name: 'Bola de Ouro',
  timezone: 'America/Sao_Paulo',
  city: 'Taubaté',
  role: 'owner',
};

const EVERY_DAY = [0, 1, 2, 3, 4, 5, 6];

function group(
  id: string,
  name: string,
  start: string,
  end: string,
  category: string | null,
  weekdays: number[] = EVERY_DAY,
) {
  return {
    id,
    school_id: SCHOOL.id,
    name,
    weekdays,
    start_time: start,
    end_time: end,
    category,
    capacity: null,
    active: true,
  } satisfies ClassGroup;
}

const GROUPS: ClassGroup[] = [
  group('sub9', 'Sub-9 manhã', '08:00:00', '09:00:00', 'Sub-9'),
  group('sub11', 'Futsal Sub-11', '17:00:00', '18:00:00', null),
  group('sub13', 'Sub-13 noite', '18:30:00', '19:30:00', 'Sub-13'),
  // Terça e quinta, ao mesmo tempo que o Sub-13 noite: os dois lado a lado na grade da semana.
  group('fut7', 'Fut7 Sub-13', '18:00:00', '19:00:00', 'Sub-13', [2, 4]),
  // Turma longa no sábado: o bloco mostra nome, horário e alunos.
  group('sabado', 'Escolinha de sábado', '09:00:00', '10:30:00', null, [6]),
];

/** [nome, responsável, turmas, ativo]: nomes longos de propósito, para ver a quebra de linha. */
const PEOPLE: [string, string, string[], boolean][] = [
  ['Arthur Lima', 'Carla Lima', ['sub9'], true],
  ['Helena Duarte', 'Marcos Duarte', ['sub9'], true],
  ['Davi Rocha', 'Juliana Rocha', ['sub13'], true],
  [
    'Maria Eduarda Figueiredo Albuquerque',
    'Ana Paula Figueiredo Albuquerque',
    ['sub9', 'sub13'],
    true,
  ],
  ['Gael Ferreira', 'Roberta Ferreira', ['sub11'], true],
  ['Isaac Costa', 'Adriana Costa', ['sub9'], true],
  ['Noah Carvalho', 'Paulo Carvalho', ['sub13'], true],
  ['Ana Clara Souza', 'Márcia Souza', ['sub11'], true],
  ['Bernardo Souza', 'Márcia Souza', ['sub9'], true],
  ['Enzo Martins', 'Renata Martins', [], true],
  ['Lorenzo Dias', 'Fábio Dias', ['sub11'], true],
  ['Joaquim Ribeiro', 'Sônia Ribeiro', ['sub13'], false],
];

const STUDENTS: StudentListItem[] = PEOPLE.map(
  ([name, guardianName, classGroupIds, active], i) => ({
    id: `aluno-${i}`,
    name,
    active,
    guardianName,
    classGroupIds: active ? classGroupIds : [],
  }),
);

const CONTACTS: StudentContact[] = PEOPLE.map(([name, guardianName, , active], i) => ({
  id: `aluno-${i}`,
  name,
  active,
  guardian: {
    id: `responsavel-${i}`,
    name: guardianName,
    phone: `+5512990000${String(i).padStart(3, '0')}`,
  },
}));

/**
 * Monta o início fictício de hoje: semana com chamadas, sequências e oito sumidos (lista longa,
 * com nome comprido: o caso do painel que quebrava na tarefa 31).
 */
function homeData(today: string) {
  const active = STUDENTS.filter((student) => student.active);
  const students: ActiveStudent[] = active.map((student, i) => ({
    id: student.id,
    name: student.name,
    classGroupIds: student.classGroupIds,
    // Os 5 primeiros entraram este mês.
    createdAt: i < 5 ? `${today}T12:00:00Z` : '2026-02-02T12:00:00Z',
  }));
  const monday = weekStart(today);
  const weekSessions: SessionSummary[] = [];
  for (let day = monday; day <= today; day = addDays(day, 1)) {
    for (const item of GROUPS) {
      if (!item.weekdays.includes(weekdayOf(day))) continue;
      // Hoje, só o Sub-9 já tem chamada (as outras turmas são mais tarde).
      if (day === today && item.id !== 'sub9') continue;
      weekSessions.push({
        classGroupId: item.id,
        date: day,
        cancelled: false,
        cancelReason: null,
        present: 12,
        total: 14,
      });
    }
  }
  const missingIds = new Set([
    'aluno-2',
    'aluno-3',
    'aluno-4',
    'aluno-5',
    'aluno-6',
    'aluno-7',
    'aluno-8',
    'aluno-10',
  ]);
  const history: StudentAttendance[] = students.map((student, i) => {
    const status: AttendanceStatus = missingIds.has(student.id) ? 'absent' : 'present';
    const length = missingIds.has(student.id) ? 4 : 24 - i * 2;
    const entries: AttendanceEntry[] = Array.from({ length }, (_, k) => ({
      date: addDays(today, -(length - k)),
      classGroupId: student.classGroupIds[0] ?? 'sub9',
      startTime: '08:00:00',
      status,
    }));
    return {
      studentId: student.id,
      history: entries,
      recent: student.classGroupIds.map((classGroupId) => ({
        classGroupId,
        sessions: [
          { date: addDays(today, -1), status },
          { date: addDays(today, -2), status },
        ],
      })),
    };
  });
  return {
    core: {
      status: 'ready' as const,
      data: { groups: GROUPS, hasAnyClassGroup: true, students, weekSessions },
    },
    history: { status: 'ready' as const, data: history },
    finance: demoFinanceSummary({
      schoolId: SCHOOL.id,
      today,
      activeStudents: students.map(({ id, name }) => ({ id, name })),
    }),
  };
}

const SCREENS = {
  inicio: 'Início',
  alunos: 'Alunos',
  turma: 'Tela da turma',
  busca: 'Busca (celular: tela cheia; computador: digite no topo)',
  equipe: 'Equipe (dono sem nome: aviso no topo; Editar nome abre a janela)',
  meusDados: 'Meus dados (nome e apelido de quem está usando)',
  editarTurma: 'Editar turma (horário 18:10 a 19:30: mude o início e veja o fim)',
  inicioTreinador: 'Início do treinador (grade sem "Nova turma")',
  semanaEstados: 'Treinos da semana: carregando, erro e vazio (dono e treinador)',
  mensalidadeAluno: 'Mensalidade do aluno (cartão da ficha e formulário com desconto)',
  mensalidadeTurma: 'Mensalidade da turma (sem desconto, escolha do mês)',
  importarMensalidades: 'Importar mensalidades: prévia com problemas e alunos sem mensalidade',
  financeiro: 'Financeiro: números do mês, atrasadas de outros meses e lista',
  financeiroVazio: 'Financeiro sem cobrança no mês',
  naoReceberam: 'Quem não recebeu: a última mensagem automática não chegou (Mandar pelo WhatsApp)',
  naoReceberamVazio: 'Quem não recebeu: todos receberam',
  cobranca: 'Cobrança atrasada (baixa por fora e cancelar)',
  cobrancaPaga: 'Cobrança paga por fora (desfazer)',
  inativarComCobrancas: 'Inativar aluno com cobranças em aberto (a escolha)',
  comunicados: 'Comunicados: enviado, agendado e cancelado (dono)',
  comunicadosTreinador: 'Comunicados do treinador: só os enviados, sem "Novo comunicado"',
  comunicadosVazio: 'Comunicados: nenhum ainda',
  novoComunicado: 'Novo comunicado (escolha "Escolher turmas" para os chips)',
  comunicadoEnviado: 'Comunicado enviado: texto, copiar e quem não recebeu',
  comunicadoAgendado: 'Comunicado agendado para as 08:00 (cancelar envio)',
  comunicadoTreinador: 'Comunicado visto pelo treinador (sem envios)',
  comunicadoEnviando: 'Comunicado logo depois de enviar (o envio continua em segundo plano)',
  responsavel: 'Página do responsável (cobranças com Pix, uma atrasada sem Pix, pagamentos)',
  responsavelEmDia: 'Página do responsável sem mensalidade em aberto',
  responsavelTermos: 'Página do responsável no primeiro acesso: aceite dos termos e WhatsApp',
  responsavelCorClara: 'Página do responsável com cor clara (amarelo: borda no topo e no botão)',
  configuracoes: 'Configurações: cor e escudo da página dos pais (escolha Amarelo para a borda)',
  responsavelLinkInvalido:
    'Página do responsável: link que não vale (errado, vencido ou desativado)',
  responsavelTentativas: 'Página do responsável: muitas tentativas',
  responsavelSemConexao: 'Página do responsável: sem conexão',
  linkResponsavel: 'Ficha do aluno: cartão "Página do responsável" (enviar e desativar o link)',
} as const;
type GuardianPageScreen =
  | 'responsavel'
  | 'responsavelEmDia'
  | 'responsavelTermos'
  | 'responsavelCorClara'
  | 'responsavelLinkInvalido'
  | 'responsavelTentativas'
  | 'responsavelSemConexao';
const GUARDIAN_PAGE_STATUS = {
  responsavel: 'ready',
  responsavelEmDia: 'ready',
  responsavelTermos: 'ready',
  responsavelCorClara: 'ready',
  responsavelLinkInvalido: 'invalid',
  responsavelTentativas: 'limited',
  responsavelSemConexao: 'network',
} as const satisfies Record<GuardianPageScreen, string>;

function isGuardianPageScreen(screen: string): screen is GuardianPageScreen {
  return screen in GUARDIAN_PAGE_STATUS;
}

/** A página do responsável com dados fictícios (sem a moldura do app do dono). */
/**
 * Cobranças fictícias da página do responsável: uma atrasada do mês passado (sem Pix pronto),
 * as duas deste mês com o Pix fictício e três pagamentos. Sem cobrança: nada em aberto.
 */
function devGuardianInvoices(today: string, screen: GuardianPageScreen): GuardianInvoices {
  const month = monthStart(today);
  const last = addMonths(month, -1);
  const id = (n: number) => `00000000-0000-4000-8000-0000000001${String(n).padStart(2, '0')}`;
  const pix = (n: number) => `FUTFUTURE-PIX-FICTICIO-${id(n)}`;
  const paid = [1, 2, 3].map((back, i) => ({
    id: id(10 + i),
    studentFirstName: i === 2 ? 'Bernardo' : 'Ana',
    referenceMonth: addMonths(month, -back - 1),
    amountCents: i === 2 ? 13500 : 15000,
    paidAt: `${addMonths(month, -back - 1).slice(0, 8)}09T15:00:00Z`,
  }));
  if (screen === 'responsavelEmDia') return { today, open: [], paid };
  return {
    today,
    open: [
      {
        id: id(1),
        studentFirstName: 'Ana',
        referenceMonth: last,
        dueDate: `${last.slice(0, 8)}10`,
        amountCents: 15000,
        status: 'overdue',
        pixCopyPaste: null,
        pixExpiresAt: null,
      },
      {
        id: id(2),
        studentFirstName: 'Ana',
        referenceMonth: month,
        dueDate: addDays(addMonths(month, 1), -1),
        amountCents: 15000,
        status: 'pending',
        pixCopyPaste: pix(2),
        pixExpiresAt: null,
      },
      {
        id: id(3),
        studentFirstName: 'Bernardo',
        referenceMonth: month,
        dueDate: addDays(addMonths(month, 1), -1),
        amountCents: 13500,
        status: 'pending',
        pixCopyPaste: pix(3),
        pixExpiresAt: null,
      },
    ],
    paid,
  };
}

/**
 * Presença do mês e comunicados fictícios da página do responsável: Ana com chamadas dos
 * últimos dias (uma falta e uma justificada), Bernardo sem chamada; dois comunicados, um com
 * texto longo em parágrafos.
 */
function devGuardianAttendanceAndAnnouncements(
  today: string,
): Pick<GuardianPage, 'attendance' | 'announcements'> {
  const month = monthStart(today);
  const days = [6, 4, 2, 0].map((back) => addDays(today, -back)).filter((day) => day >= month);
  const statuses = ['present', 'absent', 'excused', 'present'] as const;
  return {
    attendance: {
      month,
      today,
      children: [
        {
          id: '00000000-0000-4000-8000-000000000001',
          firstName: 'Ana',
          entries: days.map((date, i) => ({
            date,
            classGroupName: i % 2 === 0 ? 'Sub-9 Manhã' : 'Futsal Sub-11 Avançado',
            status: statuses[i]!,
          })),
        },
        { id: '00000000-0000-4000-8000-000000000002', firstName: 'Bernardo', entries: [] },
      ],
    },
    announcements: {
      items: [
        {
          id: '00000000-0000-4000-8000-000000000201',
          title: 'Festival de encerramento do semestre no sábado',
          body:
            'Oi, famílias!\n\nNo sábado teremos o festival de encerramento, das 8h às 12h, no ' +
            'campo da escola. Tragam garrafinha de água e protetor solar.\n\n' +
            'Os treinos da semana seguem normais.',
          sentAt: new Date(Date.parse(today + 'T15:00:00Z')).toISOString(),
          classGroupNames: ['Futsal Sub-11 Avançado', 'Sub-9 Manhã'],
        },
        {
          id: '00000000-0000-4000-8000-000000000202',
          title: 'Feriado na sexta',
          body: 'Sem treino na sexta-feira por causa do feriado.',
          sentAt: new Date(Date.parse(addDays(today, -5) + 'T15:00:00Z')).toISOString(),
          classGroupNames: [],
        },
      ],
    },
  };
}

function DevGuardianPage({ screen, at }: { screen: GuardianPageScreen; at: Date }) {
  const status = GUARDIAN_PAGE_STATUS[screen];
  if (status !== 'ready') {
    return <GuardianPageView state={{ status }} onRetry={() => undefined} />;
  }
  return (
    <GuardianPageView
      state={{
        status: 'ready',
        page: {
          school: {
            name: 'Escolinha Bola de Ouro',
            // Amarelo: a cor clara, com a borda no topo e no botão.
            brandColor:
              screen === 'responsavelCorClara'
                ? SCHOOL_COLOR_PRESETS.find((preset) => preset.name === 'Amarelo')!.value
                : null,
            timezone: SCHOOL.timezone,
            logoUrl: null,
          },
          guardian: { firstName: 'Mariana' },
          children: [
            { id: '00000000-0000-4000-8000-000000000001', firstName: 'Ana' },
            { id: '00000000-0000-4000-8000-000000000002', firstName: 'Bernardo' },
          ],
          expiresAt: new Date(at.getTime() + 30 * 24 * 60 * 60 * 1000).toISOString(),
          consent: {
            termsVersion: GUARDIAN_TERMS_VERSION,
            termsAccepted: screen !== 'responsavelTermos',
            whatsappVersion: GUARDIAN_WHATSAPP_CONSENT_VERSION,
            whatsappAllowed: false,
          },
          ...(screen === 'responsavelTermos'
            ? { invoices: null, attendance: null, announcements: null }
            : {
                invoices: devGuardianInvoices(schoolToday(SCHOOL.timezone, at), screen),
                ...devGuardianAttendanceAndAnnouncements(schoolToday(SCHOOL.timezone, at)),
              }),
        },
      }}
      onRetry={() => undefined}
    />
  );
}

/** Configurações em memória: a cor salva só nesta tela; o escudo não sobe para lugar nenhum. */
const DEV_SETTINGS_API: SchoolSettingsApi = (() => {
  let brand: SchoolBrand = { brandColor: null, logoPath: null, logoUrl: null };
  return {
    getSchoolBrand: async () => ({ data: brand, error: null }),
    saveSchoolColor: async (_schoolId, color) => {
      brand = { ...brand, brandColor: color };
      return { data: null, error: null };
    },
    uploadSchoolLogo: async () => ({
      data: null,
      error: 'Na tela de desenvolvimento o escudo não sobe. Use a tela de verdade.',
    }),
    removeSchoolLogo: async () => {
      brand = { ...brand, logoPath: null, logoUrl: null };
      return { data: null, error: null };
    },
  };
})();

/** O link do responsável na ficha: nada vai ao banco nem abre o WhatsApp. */
const DEV_GUARDIAN_LINK_API: GuardianLinkApi = {
  issueGuardianLink: async () => ({
    data: {
      url: 'http://localhost:8081/responsavel#LinkFicticioSoParaAsTelasDeDesenvolvimento',
      expiresAt: new Date(Date.now() + 30 * 24 * 60 * 60 * 1000).toISOString(),
    },
    error: null,
  }),
  revokeGuardianLinks: async () => ({ data: { revoked: 3 }, error: null }),
  openUrl: async () => undefined,
};
type ScreenKey = keyof typeof SCREENS;

const DAY = 24 * 60 * 60 * 1000;

/**
 * Cobranças fictícias do Financeiro: as do mês (pagas, pagas por fora, pendentes, uma
 * cancelada, uma pendente já vencida) e duas atrasadas do mês passado. Nomes longos de
 * propósito. Baixa, desfazer e cancelar mudam só a memória desta tela.
 */
function devFinanceInvoices(today: string): FinanceInvoice[] {
  const month = monthStart(today);
  const lastMonth = addMonths(month, -1);
  const statuses: FinanceInvoice['status'][] = [
    'paid',
    'paid_manual',
    'pending',
    'pending',
    'paid',
    'pending',
    'cancelled',
    'paid',
    'paid_manual',
    'pending',
    'paid',
  ];
  const active = PEOPLE.filter(([, , , isActive]) => isActive);
  const rows: FinanceInvoice[] = active.map(([name, guardianName, classGroupIds], i) => {
    const status = statuses[i % statuses.length]!;
    // A quarta pendente venceu ontem (atrasada de fato, antes do mark-overdue rodar).
    const dueDate =
      i === 3 && today.slice(8) !== '01' ? addDays(today, -1) : addDays(addMonths(month, 1), -1);
    const paid = status === 'paid' || status === 'paid_manual';
    return {
      id: `cobranca-${i}`,
      studentId: `aluno-${i}`,
      studentName: name,
      studentActive: true,
      guardianName,
      guardianPhone: `+5512990000${String(i).padStart(3, '0')}`,
      classGroupIds,
      referenceMonth: month,
      dueDate,
      amountCents: i === 4 ? 13500 : 15000,
      status,
      method: status === 'paid_manual' ? 'manual' : status === 'paid' ? 'pix' : null,
      paidAt: paid ? `${today}T15:00:00Z` : null,
      paidAmountCents: paid ? (i === 4 ? 13500 : 15000) : null,
      cancelledAt: status === 'cancelled' ? `${today}T15:00:00Z` : null,
    };
  });
  for (const [i, index] of [2, 3].entries()) {
    const [name, guardianName, classGroupIds] = active[index]!;
    rows.push({
      id: `atrasada-${i}`,
      studentId: `aluno-${index}`,
      studentName: name,
      studentActive: true,
      guardianName,
      guardianPhone: `+5512990000${String(index).padStart(3, '0')}`,
      classGroupIds,
      referenceMonth: lastMonth,
      dueDate: `${lastMonth.slice(0, 8)}10`,
      amountCents: 15000,
      status: 'overdue',
      method: null,
      paidAt: null,
      paidAmountCents: null,
      cancelledAt: null,
    });
  }
  return rows;
}

/**
 * Exportação fictícia com as mesmas pessoas, turmas e cobranças da tela (acentos, apóstrofo,
 * nome longo, inativo, desconto e sem mensalidade), para conferir o .xlsx no Excel e no Sheets.
 */
function devSchoolExport(today: string, rows: readonly FinanceInvoice[]): SchoolExportData {
  const people: [string, string, string[], boolean][] = [
    ...PEOPLE,
    ["Joana D'Ávila Conceição", "Lúcia D'Ávila", [], false],
  ];
  return {
    today,
    students: people.map(([name], i) => ({
      id: `aluno-${i}`,
      name,
      guardian_id: `resp-${i}`,
      active: people[i]![3],
      created_at: '2026-02-03T13:00:00Z',
      birth_date: i % 3 === 0 ? `201${i % 10}-0${(i % 9) + 1}-15` : null,
      tuition_amount_cents: i === people.length - 1 ? null : 15000,
      tuition_due_day: i === people.length - 1 ? null : 10,
      tuition_discount_percent: i === 4 ? 10 : i === people.length - 1 ? null : 0,
      tuition_discount_reason: i === 4 ? 'sibling' : null,
    })),
    guardians: people.map(([, guardianName], i) => ({
      id: `resp-${i}`,
      name: guardianName,
      phone: `+5512990000${String(i).padStart(3, '0')}`,
      email: i % 2 === 0 ? `responsavel${i}@exemplo.test` : null,
    })),
    class_groups: GROUPS.map(
      ({ id, name, weekdays, start_time, end_time, category, capacity, active }) => ({
        id,
        name,
        weekdays,
        start_time,
        end_time,
        category,
        capacity,
        active,
      }),
    ),
    enrollments: people.flatMap(([, , classGroupIds, active], i) =>
      active
        ? classGroupIds.map((class_group_id) => ({ student_id: `aluno-${i}`, class_group_id }))
        : [],
    ),
    invoices: rows.map((row) => ({
      student_id: row.studentId,
      guardian_id: row.studentId.replace('aluno-', 'resp-'),
      reference_month: row.referenceMonth,
      due_date: row.dueDate,
      amount_cents: row.amountCents,
      status: row.status,
      method: row.method,
      paid_at: row.paidAt,
      paid_amount_cents: row.paidAmountCents,
      cancelled_at: row.cancelledAt,
    })),
  };
}

/**
 * Quem não recebeu, fictício: nomes longos de propósito, um com os dois canais, um aviso de pago
 * e um sem telefone; e dois que ainda não autorizaram o WhatsApp. "Mandar pelo WhatsApp" não abre
 * nada aqui (só marca a linha).
 */
function devNotificationFailures(today: string): NotificationFailure[] {
  const active = PEOPLE.filter(([, , , isActive]) => isActive);
  // Os dois últimos: o WhatsApp não saiu porque ainda não autorizaram (tarefa 17).
  const kinds: NotificationFailure['kind'][] = [
    'due_today',
    'overdue_7',
    'paid',
    'reminder_before',
    'due_today',
    'overdue_1',
  ];
  return kinds.map((kind, i) => {
    const [studentName, guardianName] = active[i]!;
    return {
      guardianId: `responsavel-${i}`,
      guardianName,
      guardianPhone: i === 3 ? null : `+5512990000${String(i).padStart(3, '0')}`,
      invoiceId: `cobranca-${i}`,
      studentName,
      kind,
      channels: i === 0 ? ['email', 'whatsapp'] : ['whatsapp'],
      at: `${addDays(today, -i)}T12:00:00Z`,
      dueDate:
        kind === 'overdue_7'
          ? addDays(today, -7)
          : kind === 'reminder_before'
            ? addDays(today, 3)
            : today,
      amountCents: 15000,
      invoiceStatus: kind === 'paid' ? 'paid' : 'pending',
      reason: i >= 4 ? 'without_consent' : 'failed',
    };
  });
}

function devFailuresApi(today: string, empty = false): NotificationFailuresApi {
  return {
    getNotificationFailures: async () => ({
      data: empty ? [] : devNotificationFailures(today),
      error: null,
    }),
    issueGuardianLink: DEV_GUARDIAN_LINK_API.issueGuardianLink,
    openUrl: async () => undefined,
  };
}

/** Financeiro e cobrança fictícios em memória (`empty`: escola sem cobrança no mês). */
function devFinanceApi(today: string, empty = false): FinanceViewApi & InvoiceViewApi {
  let rows = empty ? [] : devFinanceInvoices(today);
  const update = (id: string, patch: Partial<FinanceInvoice>) => {
    rows = rows.map((row) => (row.id === id ? { ...row, ...patch } : row));
    const row = rows.find((candidate) => candidate.id === id)!;
    return { data: { id, status: row.status, paid_at: row.paidAt }, error: null };
  };
  return {
    getFinanceInvoices: async (_schoolId, month) => ({
      data: {
        today,
        month,
        invoices: rows.filter(
          (row) =>
            row.referenceMonth === month ||
            row.status === 'overdue' ||
            (row.status === 'pending' && row.dueDate < today),
        ),
      },
      error: null,
    }),
    listClassGroups: async () => ({ data: GROUPS, error: null }),
    getSchoolExport: async () => ({ data: devSchoolExport(today, rows), error: null }),
    getNotificationFailures: async () => ({
      data: empty ? [] : devNotificationFailures(today),
      error: null,
    }),
    // De verdade: na web baixa o .xlsx fictício (para abrir no Excel e no Google Sheets).
    downloadExport,
    getInvoice: async (_schoolId, id) => {
      const invoice = rows.find((row) => row.id === id);
      return invoice
        ? { data: { today, invoice }, error: null }
        : { data: null, error: 'Não encontramos essa cobrança.' };
    },
    markPaidManual: async (id, paidOn) =>
      update(id, {
        status: 'paid_manual',
        method: 'manual',
        paidAt: `${paidOn}T15:00:00Z`,
        paidAmountCents: rows.find((row) => row.id === id)?.amountCents ?? null,
      }),
    undoManualPayment: async (id) => {
      const row = rows.find((candidate) => candidate.id === id)!;
      return update(id, {
        status: row.dueDate < today ? 'overdue' : 'pending',
        method: null,
        paidAt: null,
        paidAmountCents: null,
      });
    },
    cancelInvoice: async (id) =>
      update(id, { status: 'cancelled', cancelledAt: `${today}T15:00:00Z` }),
  };
}

/** Equipe fictícia em memória: convidar, trocar e remover funcionam só nesta tela. */
function devTeamApi(): TeamApi {
  let members: TeamMember[] = [
    {
      member_id: 'm1',
      role: 'owner' as const,
      email: 'dono.exemplo@escolinha.test',
      // Sem nome: o aviso "Como você quer aparecer na equipe?" aparece no topo.
      full_name: null,
      nickname: null,
      created_at: '2026-10-01T12:00:00Z',
      is_me: true,
    },
    {
      member_id: 'm2',
      role: 'admin' as const,
      email: 'secretaria@escolinha.test',
      full_name: 'Mariana Costa Ribeiro',
      nickname: null,
      created_at: '2026-10-05T12:00:00Z',
      is_me: false,
    },
    {
      member_id: 'm3',
      role: 'coach' as const,
      email: 'professor.com.um.email.bem.comprido.exemplo@escolinha-bola-de-ouro.test',
      full_name: 'Leonardo Albuquerque de Souza Bittencourt Vasconcelos',
      nickname: 'Prof. Léo',
      created_at: '2026-10-08T12:00:00Z',
      is_me: false,
    },
    {
      member_id: 'm4',
      role: 'coach' as const,
      email: 'treino.manha@escolinha.test',
      // Membro antigo: aparece pelo e-mail.
      full_name: null,
      nickname: null,
      created_at: '2026-10-09T12:00:00Z',
      is_me: false,
    },
  ];
  let invites: PendingInvite[] = [
    {
      id: 'c1',
      role: 'coach',
      createdAt: new Date(Date.now() - 2 * DAY).toISOString(),
      expiresAt: new Date(Date.now() + 5 * DAY).toISOString(),
    },
  ];
  let next = 1;
  return {
    listTeamMembers: async () => ({ data: sortTeamMembers(members), error: null }),
    listPendingInvites: async () => ({ data: invites, error: null }),
    createInvite: async (_schoolId, role) => {
      const expiresAt = new Date(Date.now() + 7 * DAY).toISOString();
      const id = `novo-${next++}`;
      invites = [{ id, role, createdAt: new Date().toISOString(), expiresAt }, ...invites];
      return {
        data: { inviteId: id, token: 'TokenFicticioSoParaDesenvolvimento_0123456', expiresAt },
        error: null,
      };
    },
    revokeInvite: async (id) => {
      invites = invites.filter((invite) => invite.id !== id);
      return { data: true, error: null };
    },
    changeMemberRole: async (id, role) => {
      members = members.map((member) => (member.member_id === id ? { ...member, role } : member));
      return { data: true, error: null };
    },
    removeMember: async (id) => {
      members = members.filter((member) => member.member_id !== id);
      return { data: true, error: null };
    },
    setMemberName: async (id, names) => {
      members = members.map((member) =>
        member.member_id === id
          ? { ...member, full_name: names.fullName, nickname: names.nickname }
          : member,
      );
      return { data: names, error: null };
    },
  };
}

/** "Meus dados" fictício em memória: salvar funciona só nesta tela. */
function devMyDataApi(): MyDataApi {
  let me: SelfMember = { id: 'm3', fullName: 'Leonardo Souza', nickname: 'Prof. Léo' };
  return {
    getMyMember: async () => ({ data: me, error: null }),
    setMemberName: async (_id, names) => {
      me = { ...me, fullName: names.fullName, nickname: names.nickname };
      return { data: names, error: null };
    },
  };
}

const SIZES = {
  '390': { width: 390, height: 844, mode: 'narrow' },
  // O ponto em que a tela troca para o modo largo (size-wide-min).
  '768': { width: 768, height: 1024, mode: 'wide' },
  '1440': { width: 1440, height: 900, mode: 'wide' },
} as const;
type SizeKey = keyof typeof SIZES;

export default function DevScreensRoute() {
  if (!__DEV__) return <Redirect href="/" />;
  return <DevScreens />;
}

function DevScreens() {
  const theme = useTheme();
  const router = useRouter();
  const params = useLocalSearchParams<{ tela?: string; largura?: string }>();
  const screen: ScreenKey =
    params.tela && params.tela in SCREENS ? (params.tela as ScreenKey) : 'inicio';
  const sizeKey: SizeKey =
    params.largura && params.largura in SIZES ? (params.largura as SizeKey) : '390';
  const size = SIZES[sizeKey];
  const at = now();
  const today = schoolToday(SCHOOL.timezone, at);
  const data = useMemo(() => homeData(today), [today]);
  const [filter, setFilter] = useState('all');
  const teamApi = useMemo(() => devTeamApi(), []);
  const myDataApi = useMemo(() => devMyDataApi(), []);
  const financeApi = useMemo(() => devFinanceApi(today), [today]);
  const emptyFinanceApi = useMemo(() => devFinanceApi(today, true), [today]);
  const failuresApi = useMemo(() => devFailuresApi(today), [today]);
  const emptyFailuresApi = useMemo(() => devFailuresApi(today, true), [today]);
  const announcementGroups = useMemo(() => devAnnouncementGroups(GROUPS), []);
  // Meio-dia de hoje em São Paulo: os comunicados fictícios ficam iguais o dia todo.
  const announcementsAt = useMemo(() => new Date(`${today}T15:00:00.000Z`), [today]);
  const announcementsApi = useMemo(
    () => devAnnouncementsApi(announcementGroups, announcementsAt),
    [announcementGroups, announcementsAt],
  );
  const coachAnnouncementsApi = useMemo(
    () => devAnnouncementsApi(announcementGroups, announcementsAt, { coach: true }),
    [announcementGroups, announcementsAt],
  );
  const sendingAnnouncementsApi = useMemo(
    () => devAnnouncementsApi(announcementGroups, announcementsAt, { sending: true }),
    [announcementGroups, announcementsAt],
  );
  const emptyAnnouncementsApi = useMemo(
    () => devAnnouncementsApi(announcementGroups, announcementsAt, { empty: true }),
    [announcementGroups, announcementsAt],
  );

  const auth = {
    initializing: false,
    schoolPending: false,
    schoolCheckFailed: false,
    session: null,
    school: SCHOOL,
    hasSchool: true,
    retrySchoolCheck: async () => undefined,
    checkSchoolNow: async () => true,
    setSchoolCreated: () => undefined,
    recoveringPassword: false,
    setRecoveringPassword: () => undefined,
    signOut: async () => undefined,
  } satisfies AuthState;
  const search = {
    data: { status: 'ready' as const, students: STUDENTS, classGroups: GROUPS },
    load: () => undefined,
    registerInput: () => () => undefined,
  };
  const loadContacts = async (ids: string[]) => ({
    data: CONTACTS.filter((contact) => ids.includes(contact.id)),
    error: null,
  });
  const names = new Map(GROUPS.map((item) => [item.id, item.name]));
  const sub9 = GROUPS[0]!;

  let content: ReactNode;
  if (screen === 'inicio') {
    content = (
      <HomeView
        school={SCHOOL}
        at={at}
        core={data.core}
        history={data.history}
        finance={data.finance}
        retryCore={() => undefined}
        retryHistory={() => undefined}
        onSignOut={() => undefined}
        loadContacts={loadContacts}
        linkFor={DEV_GUARDIAN_LINK_API.issueGuardianLink}
      />
    );
  } else if (screen === 'alunos') {
    content = (
      <Screen
        width="page"
        top={
          <FrameHeader
            back={false}
            title="Alunos"
            actions={
              <>
                <Button
                  label="Importar planilha"
                  Icon={FileSpreadsheet}
                  variant="ghostOnFrame"
                  onPress={() => undefined}
                />
                <Button
                  label="Novo aluno"
                  Icon={Plus}
                  variant="primaryOnFrame"
                  onPress={() => undefined}
                />
              </>
            }
          />
        }
      >
        <StudentsList
          students={STUDENTS}
          groups={GROUPS}
          filter={filter}
          onFilterChange={setFilter}
          showGuardian
          onOpen={() => undefined}
        />
      </Screen>
    );
  } else if (screen === 'turma') {
    content = (
      <Screen
        width="page"
        top={
          <FrameHeader
            eyebrow="Turma"
            title={sub9.name}
            subtitle="Todos os dias, 8h às 9h · Sub-9"
            fallbackHref="/dev/telas"
            actions={
              <>
                <Button
                  label="Editar turma"
                  Icon={Pencil}
                  variant="ghostOnFrame"
                  onPress={() => undefined}
                />
                <Button
                  label="Adicionar aluno"
                  Icon={Plus}
                  variant="primaryOnFrame"
                  onPress={() => undefined}
                />
              </>
            }
          />
        }
      >
        <ClassGroupStudents
          classGroupId={sub9.id}
          students={sortByName(
            STUDENTS.filter((s) => s.active && s.classGroupIds.includes(sub9.id)),
          )}
          classGroupNames={names}
          showGuardian
          onOpen={() => undefined}
        />
      </Screen>
    );
  } else if (screen === 'financeiro') {
    content = <FinanceView school={SCHOOL} api={financeApi} now={at} />;
  } else if (screen === 'financeiroVazio') {
    content = <FinanceView school={SCHOOL} api={emptyFinanceApi} now={at} />;
  } else if (screen === 'naoReceberam') {
    content = <NotificationFailuresView school={SCHOOL} api={failuresApi} />;
  } else if (screen === 'comunicados') {
    content = <AnnouncementsView school={SCHOOL} canWrite api={announcementsApi.list} />;
  } else if (screen === 'comunicadosTreinador') {
    content = (
      <AnnouncementsView school={SCHOOL} canWrite={false} api={coachAnnouncementsApi.list} />
    );
  } else if (screen === 'comunicadosVazio') {
    content = <AnnouncementsView school={SCHOOL} canWrite api={emptyAnnouncementsApi.list} />;
  } else if (screen === 'novoComunicado') {
    content = <NewAnnouncementView school={SCHOOL} api={announcementsApi.form} />;
  } else if (screen === 'comunicadoEnviado' || screen === 'comunicadoAgendado') {
    content = (
      <AnnouncementDetailView
        school={SCHOOL}
        announcementId={screen === 'comunicadoEnviado' ? 'dev-enviado' : 'dev-agendado'}
        canWrite
        api={announcementsApi.detail}
      />
    );
  } else if (screen === 'comunicadoEnviando') {
    content = (
      <AnnouncementDetailView
        school={SCHOOL}
        announcementId="dev-enviado"
        canWrite
        api={sendingAnnouncementsApi.detail}
      />
    );
  } else if (screen === 'comunicadoTreinador') {
    content = (
      <AnnouncementDetailView
        school={SCHOOL}
        announcementId="dev-enviado"
        canWrite={false}
        api={coachAnnouncementsApi.detail}
      />
    );
  } else if (isGuardianPageScreen(screen)) {
    content = <DevGuardianPage screen={screen} at={at} />;
  } else if (screen === 'configuracoes') {
    content = <SchoolSettingsView school={SCHOOL} api={DEV_SETTINGS_API} />;
  } else if (screen === 'linkResponsavel') {
    content = (
      <Screen top={<FrameHeader eyebrow="Alunos" title="Aluno" fallbackHref="/alunos" />}>
        <GuardianPageCard
          guardian={{ id: 'dev', name: 'Mariana Fictícia Albuquerque', phone: '+5512999990000' }}
          childrenNames={['Ana Clara Albuquerque', 'Bernardo Albuquerque']}
          school={{ name: SCHOOL.name, timezone: SCHOOL.timezone }}
          api={DEV_GUARDIAN_LINK_API}
        />
      </Screen>
    );
  } else if (screen === 'naoReceberamVazio') {
    content = <NotificationFailuresView school={SCHOOL} api={emptyFailuresApi} />;
  } else if (screen === 'cobranca') {
    content = <InvoiceView school={SCHOOL} invoiceId="atrasada-0" api={financeApi} />;
  } else if (screen === 'cobrancaPaga') {
    content = <InvoiceView school={SCHOOL} invoiceId="cobranca-1" api={financeApi} />;
  } else if (screen === 'inativarComCobrancas') {
    content = <DevDeactivateChoice today={today} />;
  } else if (screen === 'equipe') {
    content = <TeamView school={SCHOOL} api={teamApi} />;
  } else if (screen === 'meusDados') {
    content = (
      <MyDataView
        schoolId={SCHOOL.id}
        userId="usuario-ficticio"
        email="professor.com.um.email.bem.comprido.exemplo@escolinha-bola-de-ouro.test"
        api={myDataApi}
      />
    );
  } else if (screen === 'inicioTreinador') {
    content = (
      <HomeView
        school={{ ...SCHOOL, role: 'coach' }}
        at={at}
        core={data.core}
        history={data.history}
        finance={null}
        retryCore={() => undefined}
        retryHistory={() => undefined}
        onSignOut={() => undefined}
        loadContacts={loadContacts}
        linkFor={DEV_GUARDIAN_LINK_API.issueGuardianLink}
      />
    );
  } else if (screen === 'semanaEstados') {
    const card = (state: Parameters<typeof WeekScheduleCard>[0]['state'], canCreate: boolean) => (
      <WeekScheduleCard
        state={state}
        timezone={SCHOOL.timezone}
        at={at}
        studentCounts={new Map()}
        canCreate={canCreate}
      />
    );
    content = (
      <Screen
        width="form"
        top={<FrameHeader title="Treinos da semana" fallbackHref="/dev/telas" />}
      >
        {card({ status: 'loading' }, true)}
        {card(
          {
            status: 'error',
            message: 'Não conseguimos carregar as turmas. Confira a internet e tente de novo.',
            onRetry: () => undefined,
          },
          true,
        )}
        {card({ status: 'ready', groups: [] }, true)}
        {card({ status: 'ready', groups: [] }, false)}
      </Screen>
    );
  } else if (screen === 'mensalidadeAluno') {
    const month = monthStart(today);
    const versions = [
      {
        id: 'v1',
        studentId: 'a1',
        startMonth: addMonths(month, -2),
        amountCents: 15000,
        dueDay: 31,
        discountPercent: 15,
        discountReason: 'sibling' as const,
      },
      {
        id: 'v2',
        studentId: 'a1',
        startMonth: addMonths(month, 1),
        amountCents: 125050,
        dueDay: 31,
        discountPercent: 15,
        discountReason: 'sibling' as const,
      },
    ];
    content = (
      <Screen
        width="form"
        top={<FrameHeader eyebrow="Aluno" title="Mensalidade" fallbackHref="/dev/telas" />}
      >
        <TuitionSummary versions={versions} month={month} studentActive onEdit={() => undefined} />
        <Text variant="title">Maria Eduarda Albuquerque de Souza Bittencourt</Text>
        <TuitionForm
          initial={null}
          rule={{ kind: 'choice', options: [month, addMonths(month, 1)] }}
          today={today}
          withDiscount
          submitLabel="Salvar mensalidade"
          onSubmit={async () => null}
        />
      </Screen>
    );
  } else if (screen === 'mensalidadeTurma') {
    const month = monthStart(today);
    content = (
      <Screen
        width="form"
        top={
          <FrameHeader
            eyebrow="Turma"
            title="Mensalidade da turma"
            subtitle={sub9.name}
            fallbackHref="/dev/telas"
          />
        }
      >
        <Text>{`O valor vale para 18 alunos ativos de ${sub9.name}.`}</Text>
        <TuitionForm
          initial={null}
          rule={{ kind: 'choice', options: [month, addMonths(month, 1)] }}
          today={today}
          withDiscount={false}
          submitLabel="Aplicar à turma"
          startNote="Quem já recebeu a cobrança deste mês muda só a partir do mês que vem. O desconto de cada aluno continua."
          onSubmit={async () => null}
        />
      </Screen>
    );
  } else if (screen === 'importarMensalidades') {
    const preview = validateTuitionRows(
      [
        {
          line: 2,
          name: 'Maria Eduarda Albuquerque de Souza',
          guardianPhone: '(12) 99999-0101',
          amount: '1.250,00',
        },
        { line: 3, name: 'Pedro Henrique Lima', guardianPhone: '12999990102', amount: '150' },
        { line: 4, name: 'Aluno que não existe', guardianPhone: '12999990103', amount: '150' },
        { line: 5, name: 'Joana Prado', guardianPhone: '12999990104', amount: 'cento e cinquenta' },
        { line: 6, name: 'Pedro Henrique Lima', guardianPhone: '12999990102', amount: '150' },
      ],
      {
        students: [
          {
            id: 's1',
            name: 'Maria Eduarda Albuquerque de Souza',
            guardianPhone: '+5512999990101',
            active: true,
            latestAmountCents: null,
          },
          {
            id: 's2',
            name: 'Pedro Henrique Lima',
            guardianPhone: '+5512999990102',
            active: true,
            latestAmountCents: 15000,
          },
          {
            id: 's4',
            name: 'Joana Prado',
            guardianPhone: '+5512999990104',
            active: true,
            latestAmountCents: 15000,
          },
        ],
      },
    );
    content = (
      <Screen top={<FrameHeader title="Importar mensalidades" fallbackHref="/dev/telas" />}>
        <TuitionPreviewStep
          preview={preview}
          newPlans={1}
          today={today}
          sending={false}
          message={null}
          onConfirm={() => undefined}
          onRestart={() => undefined}
          onSeeStudents={() => undefined}
        />
      </Screen>
    );
  } else if (screen === 'editarTurma') {
    content = (
      <Screen width="form" top={<FrameHeader title="Editar turma" fallbackHref="/dev/telas" />}>
        <ClassGroupForm
          initial={{ ...sub9, start_time: '18:10:00', end_time: '19:30:00' }}
          submitLabel="Salvar turma"
          onSubmit={async () => null}
        />
      </Screen>
    );
  } else {
    content =
      size.mode === 'narrow' ? (
        <SearchScreen />
      ) : (
        <HomeView
          school={SCHOOL}
          at={at}
          core={data.core}
          history={data.history}
          finance={data.finance}
          retryCore={() => undefined}
          retryHistory={() => undefined}
          onSignOut={() => undefined}
          loadContacts={loadContacts}
        />
      );
  }

  const link = (label: string, tela: ScreenKey, largura: SizeKey) => {
    const selected = tela === screen && largura === sizeKey;
    return (
      <Pressable
        key={`${tela}-${largura}`}
        accessibilityRole="link"
        accessibilityState={{ selected }}
        onPress={() => router.setParams({ tela, largura })}
        style={{
          paddingHorizontal: theme.space[3],
          paddingVertical: theme.space[2],
          borderRadius: theme.radius.sm,
          backgroundColor: selected ? theme.colors.brandTint : theme.colors.surfaceRaised,
        }}
      >
        <Text variant="label">{label}</Text>
      </Pressable>
    );
  };

  return (
    <ScrollView
      style={{ backgroundColor: theme.colors.border }}
      contentContainerStyle={{ padding: theme.space[4], gap: theme.space[4] }}
    >
      <View style={[styles.wrap, { gap: theme.space[2] }]}>
        {(Object.keys(SCREENS) as ScreenKey[]).flatMap((tela) =>
          (Object.keys(SIZES) as SizeKey[]).map((largura) =>
            link(`${SCREENS[tela]} · ${largura}`, tela, largura),
          ),
        )}
      </View>
      <Text variant="caption" color="inkMuted">
        Dados fictícios. Clique em “Mandar mensagem aos pais” e “Cobrar pelo WhatsApp” para ver os
        painéis.
      </Text>
      <View
        testID="dev-screen-frame"
        style={{
          width: size.width,
          height: size.height,
          overflow: 'hidden',
          alignSelf: 'flex-start',
        }}
      >
        <AuthContext.Provider value={auth}>
          <SearchContext.Provider value={search}>
            <LayoutModeOverride.Provider value={size.mode}>
              {/* A página do responsável não tem a moldura do app do dono. */}
              {isGuardianPageScreen(screen) ? (
                content
              ) : (
                <AppFrame
                  bottomNav={
                    screen === 'inicio' ||
                    screen === 'alunos' ||
                    screen === 'financeiro' ||
                    screen === 'financeiroVazio'
                  }
                >
                  {content}
                </AppFrame>
              )}
            </LayoutModeOverride.Provider>
          </SearchContext.Provider>
        </AuthContext.Provider>
      </View>
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  wrap: { flexDirection: 'row', flexWrap: 'wrap' },
});

/**
 * A confirmação de inativar da ficha do aluno, com três cobranças em aberto (uma atrasada de
 * outro mês, a do mês e uma pendente). Os botões só mudam a mensagem desta tela.
 */
function DevDeactivateChoice({ today }: { today: string }) {
  const [done, setDone] = useState<string | null>(null);
  const month = monthStart(today);
  const invoices: OpenInvoice[] = [
    {
      id: 'aberta-1',
      reference_month: addMonths(month, -2),
      due_date: addDays(addMonths(month, -2), 9),
      amount_cents: 15000,
      status: 'overdue',
    },
    {
      id: 'aberta-2',
      reference_month: addMonths(month, -1),
      due_date: addDays(addMonths(month, -1), 9),
      amount_cents: 12750,
      status: 'pending',
    },
    {
      id: 'aberta-3',
      reference_month: month,
      due_date: addDays(month, 27),
      amount_cents: 12750,
      status: 'pending',
    },
  ];
  const name = 'Maria Eduarda Albuquerque de Oliveira Santos';
  return (
    <Screen top={<FrameHeader eyebrow="Alunos" title="Aluno" fallbackHref="/dev/telas" />}>
      {done ? <Text accessibilityLiveRegion="polite">{done}</Text> : null}
      <ConfirmCard
        title={`Inativar ${name}?`}
        message={openInvoicesMessage(invoices)}
        actions={[
          {
            label: 'Inativar e cancelar as cobranças',
            onPress: () => setDone('Aluno inativado. 3 cobranças canceladas.'),
          },
          {
            label: 'Inativar e manter',
            onPress: () =>
              setDone('Aluno inativado. As cobranças em aberto continuam no Financeiro.'),
          },
          { label: 'Não inativar', onPress: () => setDone(null) },
        ]}
      >
        <OpenInvoiceList invoices={invoices} today={today} />
      </ConfirmCard>
    </Screen>
  );
}
