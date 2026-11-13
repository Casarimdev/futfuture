import {
  classGroupTuitionRequestSchema,
  importTuitionRequestSchema,
  tuitionPlanRequestSchema,
  type ClassGroupTuitionResponse,
  type ImportTuitionResponse,
} from '@futfuture/shared';
import type { FastifyInstance, FastifyReply, FastifyRequest } from 'fastify';
import { z } from 'zod';
import { authedUser } from '../auth/requireUser';

// Mensalidades (tarefa 9). Tudo com o token do usuário: as funções do banco conferem escola e
// papel. Nada aqui usa a service role.

/** 500 linhas da importação cabem com folga em ~100 KB. */
const IMPORT_BODY_LIMIT = 512 * 1024;

const idParams = z.object({ id: z.uuid() });

interface DbError {
  code?: string;
  hint?: string;
}

/** Códigos de regra que o app traduz (`tuitionErrorMessage`): voltam como 400 com o código. */
const RULE_HINTS = new Set([
  'tuition_amount_invalid',
  'tuition_due_day_invalid',
  'tuition_discount_invalid',
  'tuition_discount_reason_invalid',
  'tuition_start_month_invalid',
  'student_inactive',
  'class_group_empty',
  'import_too_many_rows',
]);

const NOT_FOUND_HINTS = new Set(['student_not_found', 'class_group_not_found']);

/** Só `code` e `hint` (fixos, sem dado digitado). `message` e `details` nunca são lidos. */
function sendDbError(request: FastifyRequest, reply: FastifyReply, error: DbError, op: string) {
  const code = error.code ?? null;
  const hint = error.hint && /^[a-z_]{1,40}$/.test(error.hint) ? error.hint : null;
  request.log.warn({ code, hint }, `${op}_failed`);
  if (code === '42501') return reply.code(403).send({ error: 'forbidden' });
  if (hint && NOT_FOUND_HINTS.has(hint)) return reply.code(404).send({ error: hint });
  if (hint && RULE_HINTS.has(hint)) return reply.code(400).send({ error: hint });
  if (hint === 'import_invalid' || hint === 'import_empty') {
    return reply.code(400).send({ error: 'invalid_request' });
  }
  return reply.code(500).send({ error: 'unknown' });
}

/** Só os caminhos dos campos com problema, nunca os valores. */
function sendInvalid(request: FastifyRequest, reply: FastifyReply, error: z.ZodError, op: string) {
  request.log.info(
    { issues: error.issues.slice(0, 5).map((issue) => issue.path.join('.')) },
    `${op}_invalid`,
  );
  return reply.code(400).send({ error: 'invalid_request' });
}

interface PlanRow {
  id: string;
  student_id: string;
  start_month: string;
  amount_cents: number;
  due_day: number;
  discount_percent: number;
  discount_reason: string | null;
}

export async function tuitionRoutes(app: FastifyInstance) {
  app.put('/students/:id/tuition-plan', async (request, reply) => {
    authedUser(request);
    const params = idParams.safeParse(request.params);
    if (!params.success) return sendInvalid(request, reply, params.error, 'set_tuition_plan');
    const body = tuitionPlanRequestSchema.safeParse(request.body);
    if (!body.success) return sendInvalid(request, reply, body.error, 'set_tuition_plan');

    const { data, error } = await request.supabase!.rpc('set_tuition_plan', {
      p_student_id: params.data.id,
      p_amount_cents: body.data.amountCents,
      p_due_day: body.data.dueDay,
      p_discount_percent: body.data.discountPercent,
      p_discount_reason: body.data.discountReason,
      p_start_month: body.data.startMonth,
    });
    if (error) return sendDbError(request, reply, error, 'set_tuition_plan');

    const plan = data as PlanRow;
    return {
      id: plan.id,
      studentId: plan.student_id,
      startMonth: plan.start_month,
      amountCents: plan.amount_cents,
      dueDay: plan.due_day,
      discountPercent: plan.discount_percent,
      discountReason: plan.discount_reason,
    };
  });

  app.put('/class-groups/:id/tuition-plan', async (request, reply) => {
    authedUser(request);
    const params = idParams.safeParse(request.params);
    if (!params.success)
      return sendInvalid(request, reply, params.error, 'set_class_group_tuition');
    const body = classGroupTuitionRequestSchema.safeParse(request.body);
    if (!body.success) return sendInvalid(request, reply, body.error, 'set_class_group_tuition');

    const { data, error } = await request.supabase!.rpc('set_class_group_tuition', {
      p_class_group_id: params.data.id,
      p_amount_cents: body.data.amountCents,
      p_due_day: body.data.dueDay,
      p_start_month: body.data.startMonth,
    });
    if (error) return sendDbError(request, reply, error, 'set_class_group_tuition');

    const result = data as {
      students: number;
      from_current_month: number;
      from_next_month: number;
    };
    const response: ClassGroupTuitionResponse = {
      students: result.students,
      fromCurrentMonth: result.from_current_month,
      fromNextMonth: result.from_next_month,
    };
    return response;
  });

  app.post('/imports/tuition', { bodyLimit: IMPORT_BODY_LIMIT }, async (request, reply) => {
    authedUser(request);
    // O schema normaliza o telefone para E.164 (toBrazilE164, o mesmo da tarefa 8): o banco
    // casa o aluno pelo telefone exatamente como está gravado.
    const parsed = importTuitionRequestSchema.safeParse(request.body);
    if (!parsed.success) return sendInvalid(request, reply, parsed.error, 'import_tuition');
    const body = parsed.data;

    const { data, error } = await request.supabase!.rpc('import_tuition_plans', {
      p_school_id: body.schoolId,
      p_source: body.source,
      p_rows: body.rows.map((row) => ({
        line: row.line,
        name: row.name,
        guardian_phone: row.guardianPhone,
        amount_cents: row.amountCents,
      })),
      p_rejected: body.rejected,
      p_due_day: body.dueDay,
      p_start_month: body.startMonth,
    });
    if (error) return sendDbError(request, reply, error, 'import_tuition');

    const result = data as { import_id: string; results: ImportTuitionResponse['results'] };
    const response: ImportTuitionResponse = { importId: result.import_id, results: result.results };
    return response;
  });
}
