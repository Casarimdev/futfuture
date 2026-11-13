import { monthName } from '@futfuture/shared';

/** "2026-11-01" → "Novembro". */
export function monthTitle(month: string): string {
  const name = monthName(month);
  return name.charAt(0).toUpperCase() + name.slice(1);
}
