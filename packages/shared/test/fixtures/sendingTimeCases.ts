/**
 * Quando sai a mensagem automática de um comunicado (tarefa 16), usados nos dois lados:
 * `nextSendingTime` (shared) e `announcement_send_at` (banco, `supabase/tests/announcements.test.ts`).
 * Das 08:00 às 21:00 (por hora e minuto, inclusive) no fuso da escola sai na hora; antes das
 * 08:00, hoje às 08:00; depois das 21:00, amanhã às 08:00. Se um lado mudar, o outro muda junto.
 *
 * Datas em UTC (ISO). São Paulo é UTC−3 e Manaus é UTC−4, sem horário de verão.
 */
export interface SendingTimeCase {
  label: string;
  timeZone: string;
  now: string;
  expected: string;
}

export const SENDING_TIME_CASES: readonly SendingTimeCase[] = [
  {
    label: '07:59 em São Paulo: hoje às 08:00',
    timeZone: 'America/Sao_Paulo',
    now: '2026-11-16T10:59:00.000Z',
    expected: '2026-11-16T11:00:00.000Z',
  },
  {
    label: '08:00 em São Paulo: na hora',
    timeZone: 'America/Sao_Paulo',
    now: '2026-11-16T11:00:00.000Z',
    expected: '2026-11-16T11:00:00.000Z',
  },
  {
    label: 'meio-dia em São Paulo: na hora',
    timeZone: 'America/Sao_Paulo',
    now: '2026-11-16T15:12:34.000Z',
    expected: '2026-11-16T15:12:34.000Z',
  },
  {
    label: '21:00 em São Paulo: na hora (inclusive)',
    timeZone: 'America/Sao_Paulo',
    now: '2026-11-17T00:00:00.000Z',
    expected: '2026-11-17T00:00:00.000Z',
  },
  {
    label: '21:00:59 em São Paulo: na hora (conta hora e minuto)',
    timeZone: 'America/Sao_Paulo',
    now: '2026-11-17T00:00:59.000Z',
    expected: '2026-11-17T00:00:59.000Z',
  },
  {
    label: '21:01 em São Paulo: amanhã às 08:00',
    timeZone: 'America/Sao_Paulo',
    now: '2026-11-17T00:01:00.000Z',
    expected: '2026-11-17T11:00:00.000Z',
  },
  {
    label: '23:59 em São Paulo: amanhã às 08:00',
    timeZone: 'America/Sao_Paulo',
    now: '2026-11-17T02:59:00.000Z',
    expected: '2026-11-17T11:00:00.000Z',
  },
  {
    label: 'meia-noite em São Paulo: hoje às 08:00',
    timeZone: 'America/Sao_Paulo',
    now: '2026-11-17T03:00:00.000Z',
    expected: '2026-11-17T11:00:00.000Z',
  },
  {
    label: '22:00 do último dia do mês em São Paulo: dia 1 às 08:00',
    timeZone: 'America/Sao_Paulo',
    now: '2026-12-01T01:00:00.000Z',
    expected: '2026-12-01T11:00:00.000Z',
  },
  {
    label: '07:30 em Manaus (já 08:30 em São Paulo): 08:00 de Manaus',
    timeZone: 'America/Manaus',
    now: '2026-11-16T11:30:00.000Z',
    expected: '2026-11-16T12:00:00.000Z',
  },
  {
    label: '21:30 em Manaus (22:30 em São Paulo): amanhã às 08:00 de Manaus',
    timeZone: 'America/Manaus',
    now: '2026-11-17T01:30:00.000Z',
    expected: '2026-11-17T12:00:00.000Z',
  },
];
