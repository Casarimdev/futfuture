import { addDays, monthName } from './attendance';
import { firstName } from './attendanceStreak';
import { formatBRL } from './money';

// Regras de cobrança que não dependem do provedor. A mensagem é reaproveitada pela tarefa 14.

/**
 * O vencimento mais recente que já passou, para o dia de vencimento `dueDay`: o deste mês se
 * hoje já passou dele; se não (hoje é o dia ou antes), o do mês anterior.
 * Ex.: dia 10, hoje 15/11 → 10/11; hoje 9/11 ou 10/11 → 10/10.
 */
export function latestPastDueDate(today: string, dueDay: number): string {
  const day = Number(today.slice(8, 10));
  const monthStart = `${today.slice(0, 8)}01`;
  const thisMonth = `${today.slice(0, 8)}${String(dueDay).padStart(2, '0')}`;
  if (day > dueDay) return thisMonth;
  const previous = addDays(monthStart, -1);
  return `${previous.slice(0, 8)}${String(dueDay).padStart(2, '0')}`;
}

/**
 * Mensagem de cobrança pelo WhatsApp (texto aprovado pelo Lucas). Sem "do(a)": o gênero do aluno
 * não é conhecido, então "de {nome}".
 */
export function overdueMessage(input: {
  guardianName: string;
  schoolName: string;
  studentName: string;
  /** Vencimento, "YYYY-MM-DD". */
  dueDate: string;
  amountCents: number;
}): string {
  return (
    `Oi, ${firstName(input.guardianName)}! Aqui é da ${input.schoolName.trim()}. ` +
    `A mensalidade de ${monthName(input.dueDate)} de ${firstName(input.studentName)} ` +
    `venceu no dia ${Number(input.dueDate.slice(8, 10))}, no valor de ${formatBRL(input.amountCents)}. ` +
    'Se já pagou, pode desconsiderar. Qualquer dúvida, é só falar.'
  );
}
