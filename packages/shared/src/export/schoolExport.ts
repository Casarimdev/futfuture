import { schoolToday } from '../attendance';
import { WEEKDAYS, joinPtBr } from '../classGroup';
import {
  INVOICE_STATUS_LABELS,
  effectiveStatus,
  type InvoiceMethod,
  type InvoiceStatus,
} from '../finance';
import { formatPhoneInput } from '../phoneInput';
import { normalizeForSearch } from '../student';
import { DISCOUNT_REASON_LABELS, type DiscountReason } from '../tuition';
import { buildXlsx, calendarDateCell, moneyCell, type XlsxCell, type XlsxSheetInput } from './xlsx';

// Exportação dos dados da escola (tarefa 10): o que `school_export` devolve vira um .xlsx com
// quatro abas. Só as colunas aprovadas pelo Lucas: sem CPF, sem observações, sem ids e sem quem
// deu baixa, cancelou ou desfez. O jsonb da função já não traz nada disso.

export interface ExportStudent {
  id: string;
  name: string;
  guardian_id: string;
  active: boolean;
  created_at: string;
  birth_date: string | null;
  tuition_amount_cents: number | null;
  tuition_due_day: number | null;
  tuition_discount_percent: number | null;
  tuition_discount_reason: DiscountReason | null;
}

export interface ExportGuardian {
  id: string;
  name: string;
  /** E.164. */
  phone: string;
  email: string | null;
}

export interface ExportClassGroup {
  id: string;
  name: string;
  weekdays: number[];
  /** "HH:MM:SS". */
  start_time: string;
  end_time: string;
  category: string | null;
  capacity: number | null;
  active: boolean;
}

export interface ExportEnrollment {
  student_id: string;
  class_group_id: string;
}

export interface ExportInvoice {
  student_id: string;
  guardian_id: string;
  reference_month: string;
  due_date: string;
  amount_cents: number;
  status: InvoiceStatus;
  method: InvoiceMethod | null;
  paid_at: string | null;
  paid_amount_cents: number | null;
  cancelled_at: string | null;
}

/** O jsonb de `school_export`. */
export interface SchoolExportData {
  today: string;
  students: ExportStudent[];
  guardians: ExportGuardian[];
  class_groups: ExportClassGroup[];
  enrollments: ExportEnrollment[];
  invoices: ExportInvoice[];
}

export const EXPORT_SHEET_HEADERS = {
  students: [
    'Nome',
    'Situação',
    'Turmas atuais',
    'Responsável',
    'Telefone do responsável',
    'Data de nascimento',
    'Mensalidade atual (R$)',
    'Desconto (%)',
    'Motivo do desconto',
    'Dia do vencimento',
    'Cadastrado em',
  ],
  guardians: ['Nome', 'Telefone', 'E-mail', 'Alunos'],
  classGroups: [
    'Nome',
    'Dias',
    'Início',
    'Fim',
    'Categoria',
    'Limite de alunos',
    'Situação',
    'Alunos ativos',
  ],
  invoices: [
    'Aluno',
    'Responsável',
    'Mês de referência',
    'Vencimento',
    'Valor (R$)',
    'Situação',
    'Forma',
    'Pago em',
    'Valor pago (R$)',
    'Cancelada em',
  ],
} as const;

export const EXPORT_SHEET_NAMES = ['Alunos', 'Responsáveis', 'Turmas', 'Cobranças'] as const;

function byName(a: string, b: string): number {
  return a.localeCompare(b, 'pt-BR');
}

/** Data de calendário, no fuso da escola, de um instante (`timestamptz`). */
function localDate(instant: string | null, timeZone: string): XlsxCell {
  return instant ? calendarDateCell(schoolToday(timeZone, new Date(instant))) : null;
}

/** "2026-11-01" → "11/2026". */
function monthCell(month: string): string {
  return `${month.slice(5, 7)}/${month.slice(0, 4)}`;
}

function methodLabel(invoice: ExportInvoice): string | null {
  if (invoice.status === 'paid_manual') return 'Pago por fora';
  if (invoice.status === 'paid') return 'Pago pelo app';
  return null;
}

/** As quatro abas, na ordem de `EXPORT_SHEET_NAMES`. `timeZone`: `schools.timezone`. */
export function buildSchoolExportSheets(
  data: SchoolExportData,
  timeZone: string,
): XlsxSheetInput[] {
  const guardians = new Map(data.guardians.map((g) => [g.id, g]));
  const groups = new Map(data.class_groups.map((c) => [c.id, c]));
  const students = new Map(data.students.map((s) => [s.id, s]));

  const groupNamesByStudent = new Map<string, string[]>();
  const activeCountByGroup = new Map<string, number>();
  for (const enrollment of data.enrollments) {
    const group = groups.get(enrollment.class_group_id);
    const student = students.get(enrollment.student_id);
    if (!group || !student) continue;
    const names = groupNamesByStudent.get(student.id) ?? [];
    names.push(group.name);
    groupNamesByStudent.set(student.id, names);
    if (student.active) {
      activeCountByGroup.set(group.id, (activeCountByGroup.get(group.id) ?? 0) + 1);
    }
  }

  const studentRows = [...data.students]
    .sort((a, b) => byName(a.name, b.name))
    .map((s): XlsxCell[] => {
      const guardian = guardians.get(s.guardian_id);
      const hasPlan = s.tuition_amount_cents !== null;
      return [
        s.name,
        s.active ? 'Ativo' : 'Inativo',
        (groupNamesByStudent.get(s.id) ?? []).sort(byName).join(', ') || null,
        guardian?.name ?? null,
        guardian ? formatPhoneInput(guardian.phone) : null,
        s.birth_date ? calendarDateCell(s.birth_date) : null,
        hasPlan ? moneyCell(s.tuition_amount_cents!) : null,
        hasPlan ? (s.tuition_discount_percent ?? 0) : null,
        s.tuition_discount_reason ? DISCOUNT_REASON_LABELS[s.tuition_discount_reason] : null,
        s.tuition_due_day,
        localDate(s.created_at, timeZone),
      ];
    });

  const studentNamesByGuardian = new Map<string, string[]>();
  for (const s of data.students) {
    const names = studentNamesByGuardian.get(s.guardian_id) ?? [];
    names.push(s.name);
    studentNamesByGuardian.set(s.guardian_id, names);
  }
  const guardianRows = [...data.guardians]
    .sort((a, b) => byName(a.name, b.name))
    .map((g): XlsxCell[] => [
      g.name,
      formatPhoneInput(g.phone),
      g.email,
      (studentNamesByGuardian.get(g.id) ?? []).sort(byName).join(', ') || null,
    ]);

  const groupRows = [...data.class_groups]
    .sort((a, b) => byName(a.name, b.name))
    .map((c): XlsxCell[] => [
      c.name,
      joinPtBr(WEEKDAYS.filter((day) => c.weekdays.includes(day.value)).map((day) => day.short)),
      c.start_time.slice(0, 5),
      c.end_time.slice(0, 5),
      c.category,
      c.capacity,
      c.active ? 'Ativa' : 'Arquivada',
      activeCountByGroup.get(c.id) ?? 0,
    ]);

  const invoiceRows = [...data.invoices]
    .sort(
      (a, b) =>
        (a.reference_month < b.reference_month
          ? -1
          : a.reference_month > b.reference_month
            ? 1
            : 0) ||
        byName(students.get(a.student_id)?.name ?? '', students.get(b.student_id)?.name ?? ''),
    )
    .map((i): XlsxCell[] => [
      students.get(i.student_id)?.name ?? null,
      guardians.get(i.guardian_id)?.name ?? null,
      monthCell(i.reference_month),
      calendarDateCell(i.due_date),
      moneyCell(i.amount_cents),
      INVOICE_STATUS_LABELS[effectiveStatus({ status: i.status, dueDate: i.due_date }, data.today)],
      methodLabel(i),
      localDate(i.paid_at, timeZone),
      i.paid_amount_cents === null ? null : moneyCell(i.paid_amount_cents),
      localDate(i.cancelled_at, timeZone),
    ]);

  return [
    { name: EXPORT_SHEET_NAMES[0], header: EXPORT_SHEET_HEADERS.students, rows: studentRows },
    { name: EXPORT_SHEET_NAMES[1], header: EXPORT_SHEET_HEADERS.guardians, rows: guardianRows },
    { name: EXPORT_SHEET_NAMES[2], header: EXPORT_SHEET_HEADERS.classGroups, rows: groupRows },
    { name: EXPORT_SHEET_NAMES[3], header: EXPORT_SHEET_HEADERS.invoices, rows: invoiceRows },
  ];
}

/** O .xlsx pronto para baixar. */
export function buildSchoolExport(data: SchoolExportData, timeZone: string): Uint8Array {
  return buildXlsx(buildSchoolExportSheets(data, timeZone));
}

/** "futfuture-escolinha-sao-jose-2026-11-13.xlsx": sem acento nem espaço. */
export function exportFileName(schoolName: string, today: string): string {
  const slug = normalizeForSearch(schoolName)
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 40)
    .replace(/-+$/, '');
  return `futfuture-${slug || 'escola'}-${today}.xlsx`;
}
