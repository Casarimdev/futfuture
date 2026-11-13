import type { NewInvoice, TuitionPlanVersion } from '@futfuture/shared';
import { describe, expect, it } from 'vitest';
import {
  generateMonthlyInvoices,
  insertWithFallback,
  type JobLogEntry,
} from '../src/system/jobs/generateMonthlyInvoices';
import { markOverdue } from '../src/system/jobs/markOverdue';
import { parseJobArgs } from '../src/system/jobs/run';
import {
  StoreError,
  type JobSchool,
  type JobStore,
  type MonthData,
} from '../src/system/jobs/store';

// 20/11/2026 às 12:00 em São Paulo.
const NOW = new Date('2026-11-20T15:00:00Z');
const A = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';
const B = 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb';

interface StoredInvoice extends NewInvoice {
  schoolId: string;
  status: 'pending' | 'overdue';
}

/**
 * Loja em memória que se comporta como o banco: (aluno, mês) único com ON CONFLICT DO NOTHING,
 * e um lote com uma linha recusada (`refuse`) cai inteiro, como num insert com gatilho.
 */
class MemoryStore implements JobStore {
  invoices: StoredInvoice[] = [];
  insertCalls = 0;
  refuse = new Set<string>();
  failSchools = new Set<string>();

  constructor(
    readonly schools: JobSchool[],
    readonly data: Record<string, Omit<MonthData, 'invoicedStudentIds'>>,
  ) {}

  async listSchools(ids: readonly string[] | null) {
    return this.schools.filter((s) => ids === null || ids.includes(s.id));
  }

  async loadMonth(schoolId: string, month: string): Promise<MonthData> {
    if (this.failSchools.has(schoolId)) throw new StoreError('57014');
    const data = this.data[schoolId]!;
    return {
      ...data,
      invoicedStudentIds: this.invoices
        .filter((i) => i.schoolId === schoolId && i.referenceMonth === month)
        .map((i) => i.studentId),
    };
  }

  async insertInvoices(schoolId: string, batch: readonly NewInvoice[]) {
    this.insertCalls += 1;
    const refused = batch.find((i) => this.refuse.has(i.studentId));
    if (refused) throw new StoreError('invoice_plan_mismatch');
    let created = 0;
    for (const invoice of batch) {
      const exists = this.invoices.some(
        (i) => i.studentId === invoice.studentId && i.referenceMonth === invoice.referenceMonth,
      );
      if (exists) continue;
      this.invoices.push({ ...invoice, schoolId, status: 'pending' });
      created += 1;
    }
    return created;
  }

  async markOverdue(schoolId: string, today: string) {
    let updated = 0;
    for (const invoice of this.invoices) {
      if (
        invoice.schoolId === schoolId &&
        invoice.status === 'pending' &&
        invoice.dueDate < today
      ) {
        invoice.status = 'overdue';
        updated += 1;
      }
    }
    return updated;
  }
}

function plan(studentId: string, overrides: Partial<TuitionPlanVersion> = {}): TuitionPlanVersion {
  return {
    id: `plan-${studentId}`,
    studentId,
    startMonth: '2026-11-01',
    amountCents: 15000,
    dueDay: 25,
    discountPercent: 0,
    discountReason: null,
    ...overrides,
  };
}

function schoolData(prefix: string): Omit<MonthData, 'invoicedStudentIds'> {
  const id = (n: string) => `${prefix}-${n}`;
  return {
    students: [
      { id: id('ok1'), active: true, guardianId: 'g1' },
      { id: id('ok2'), active: true, guardianId: 'g2' },
      { id: id('ok3'), active: true, guardianId: 'g3' },
      { id: id('inactive'), active: false, guardianId: 'g4' },
      { id: id('noplan'), active: true, guardianId: 'g5' },
      { id: id('bolsa'), active: true, guardianId: 'g6' },
    ],
    plans: [
      plan(id('ok1')),
      plan(id('ok2'), { discountPercent: 10, discountReason: 'sibling' }),
      // Entrou no meio do mês: o dia 10 já passou, vence hoje (20).
      plan(id('ok3'), { dueDay: 10 }),
      plan(id('inactive')),
      plan(id('bolsa'), { discountPercent: 100, discountReason: 'scholarship' }),
    ],
  };
}

function newStore() {
  return new MemoryStore(
    [
      { id: A, timezone: 'America/Sao_Paulo' },
      { id: B, timezone: 'America/Sao_Paulo' },
    ],
    { [A]: schoolData('a'), [B]: schoolData('b') },
  );
}

function collect() {
  const entries: JobLogEntry[] = [];
  return { entries, log: (entry: JobLogEntry) => entries.push(entry) };
}

describe('generate-monthly-invoices', () => {
  it('cria uma cobrança por aluno ativo com mensalidade, com desconto e vencimento certos', async () => {
    const store = newStore();
    const { log } = collect();
    const summary = await generateMonthlyInvoices(store, { now: NOW, schoolIds: [A], log });
    expect(summary).toEqual({ schools: 1, schoolsFailed: 0, changed: 3, refused: 0 });
    expect(
      store.invoices.map((i) => [i.studentId, i.amountCents, i.dueDate, i.referenceMonth]),
    ).toEqual([
      ['a-ok1', 15000, '2026-11-25', '2026-11-01'],
      ['a-ok2', 13500, '2026-11-25', '2026-11-01'],
      ['a-ok3', 15000, '2026-11-20', '2026-11-01'],
    ]);
  });

  it('rodar duas vezes seguidas: a segunda não cria nem muda nada', async () => {
    const store = newStore();
    const first = collect();
    await generateMonthlyInvoices(store, { now: NOW, schoolIds: [A], log: first.log });
    const snapshot = structuredClone(store.invoices);

    const second = collect();
    const summary = await generateMonthlyInvoices(store, {
      now: NOW,
      schoolIds: [A],
      log: second.log,
    });
    expect(summary.changed).toBe(0);
    expect(store.invoices).toEqual(snapshot);
    expect(second.entries[0]).toEqual({
      job: 'generate-monthly-invoices',
      school_id: A,
      month: '2026-11-01',
      planned: 0,
      created: 0,
      already_existing: 0,
      refused: 0,
      skipped_already_invoiced: 3,
      skipped_inactive: 1,
      skipped_no_guardian: 0,
      skipped_no_plan: 1,
      skipped_full_scholarship: 1,
    });
  });

  it('o log leva só ids, mês, códigos e contagens', async () => {
    const store = newStore();
    const { entries, log } = collect();
    await generateMonthlyInvoices(store, { now: NOW, schoolIds: [A], log });
    expect(entries).toEqual([
      {
        job: 'generate-monthly-invoices',
        school_id: A,
        month: '2026-11-01',
        planned: 3,
        created: 3,
        already_existing: 0,
        refused: 0,
        skipped_already_invoiced: 0,
        skipped_inactive: 1,
        skipped_no_guardian: 0,
        skipped_no_plan: 1,
        skipped_full_scholarship: 1,
      },
      {
        job: 'generate-monthly-invoices',
        total_schools: 1,
        total_schools_failed: 0,
        total_created: 3,
        total_refused: 0,
      },
    ]);
  });

  it('lote recusado: repete aluno por aluno, os outros entram e o recusado vai para o log', async () => {
    const store = newStore();
    store.refuse.add('a-ok2'); // no meio do lote
    const { entries, log } = collect();
    const summary = await generateMonthlyInvoices(store, { now: NOW, schoolIds: [A], log });
    expect(summary).toMatchObject({ changed: 2, refused: 1 });
    expect(store.invoices.map((i) => i.studentId)).toEqual(['a-ok1', 'a-ok3']);
    expect(entries[0]).toEqual({
      job: 'generate-monthly-invoices',
      school_id: A,
      student_id: 'a-ok2',
      code: 'invoice_plan_mismatch',
    });
    expect(entries[1]).toMatchObject({ created: 2, refused: 1 });
  });

  it('insertWithFallback em lotes: só o lote com a linha ruim cai para um por um', async () => {
    const store = newStore();
    store.refuse.add('s3');
    const invoices = ['s1', 's2', 's3', 's4', 's5'].map((studentId) => ({
      studentId,
      guardianId: 'g',
      tuitionPlanId: 'p',
      referenceMonth: '2026-11-01',
      amountCents: 15000,
      dueDate: '2026-11-25',
    }));
    const result = await insertWithFallback(store, A, invoices, 2);
    expect(result).toEqual({
      created: 4,
      refused: [{ studentId: 's3', code: 'invoice_plan_mismatch' }],
    });
    // [s1,s2] ok · [s3,s4] cai → s3, s4 · [s5] ok
    expect(store.insertCalls).toBe(5);
  });

  it('uma escola com erro não impede as outras', async () => {
    const store = newStore();
    store.failSchools.add(A);
    const { entries, log } = collect();
    const summary = await generateMonthlyInvoices(store, { now: NOW, log });
    expect(summary).toEqual({ schools: 2, schoolsFailed: 1, changed: 3, refused: 0 });
    expect(entries[0]).toEqual({ job: 'generate-monthly-invoices', school_id: A, error: '57014' });
    expect(store.invoices.every((i) => i.schoolId === B)).toBe(true);
  });

  it('só as escolas pedidas', async () => {
    const store = newStore();
    await generateMonthlyInvoices(store, { now: NOW, schoolIds: [B], log: () => {} });
    expect(new Set(store.invoices.map((i) => i.schoolId))).toEqual(new Set([B]));
  });

  it('"hoje" é o da escola: 23:30 de 30/11 em São Paulo ainda é novembro', async () => {
    const store = newStore();
    await generateMonthlyInvoices(store, {
      now: new Date('2026-12-01T02:30:00Z'),
      schoolIds: [A],
      log: () => {},
    });
    expect(store.invoices[0]?.referenceMonth).toBe('2026-11-01');
  });
});

describe('mark-overdue', () => {
  it('pendente vencida vira atrasada; no dia do vencimento não; a segunda rodada não muda nada', async () => {
    const store = newStore();
    await generateMonthlyInvoices(store, { now: NOW, schoolIds: [A], log: () => {} });

    // 21/11: a de vencimento 20 (a-ok3) atrasou; as de 25 não.
    const day21 = new Date('2026-11-21T15:00:00Z');
    const first = collect();
    const summary = await markOverdue(store, { now: day21, schoolIds: [A], log: first.log });
    expect(summary.changed).toBe(1);
    expect(store.invoices.map((i) => [i.studentId, i.status])).toEqual([
      ['a-ok1', 'pending'],
      ['a-ok2', 'pending'],
      ['a-ok3', 'overdue'],
    ]);
    expect(first.entries).toEqual([
      { job: 'mark-overdue', school_id: A, today: '2026-11-21', updated: 1 },
      {
        job: 'mark-overdue',
        total_schools: 1,
        total_schools_failed: 0,
        total_updated: 1,
        total_refused: 0,
      },
    ]);

    const snapshot = structuredClone(store.invoices);
    const second = collect();
    const again = await markOverdue(store, { now: day21, schoolIds: [A], log: second.log });
    expect(again.changed).toBe(0);
    expect(store.invoices).toEqual(snapshot);
    expect(second.entries[0]).toMatchObject({ updated: 0 });

    // No dia 25 (vencimento) ainda não atrasou.
    await markOverdue(store, {
      now: new Date('2026-11-25T15:00:00Z'),
      schoolIds: [A],
      log: () => {},
    });
    expect(store.invoices.filter((i) => i.status === 'pending')).toHaveLength(2);
  });
});

describe('argumentos do comando', () => {
  it('exige --school ou --all, nunca os dois nem nenhum', () => {
    expect(parseJobArgs(['generate-monthly-invoices', '--school', A])).toEqual({
      job: 'generate-monthly-invoices',
      schoolIds: [A],
    });
    expect(parseJobArgs(['mark-overdue', '--school', A, '--school', B])).toEqual({
      job: 'mark-overdue',
      schoolIds: [A, B],
    });
    expect(parseJobArgs(['mark-overdue', '--all'])).toEqual({
      job: 'mark-overdue',
      schoolIds: null,
    });
    expect(parseJobArgs(['mark-overdue'])).toMatch(/^Uso:/);
    expect(parseJobArgs(['mark-overdue', '--all', '--school', A])).toMatch(/^Uso:/);
    expect(parseJobArgs(['mark-overdue', '--school', 'nao-e-uuid'])).toMatch(/^Uso:/);
    expect(parseJobArgs(['apagar-tudo', '--all'])).toMatch(/^Uso:/);
  });
});
