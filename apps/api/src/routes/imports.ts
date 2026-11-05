import {
  importStudentsRequestSchema,
  type ImportStudentsRequest,
  type ImportStudentsResponse,
} from '@futfuture/shared';
import type { FastifyInstance, FastifyReply, FastifyRequest } from 'fastify';
import { authedUser } from '../auth/requireUser';

/** 500 linhas cabem com folga em ~150 KB. */
const BODY_LIMIT = 512 * 1024;

/** Hoje em São Paulo ("YYYY-MM-DD"), para "nascimento não no futuro". */
function todayInSaoPaulo(now = new Date()): string {
  return new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Sao_Paulo' }).format(now);
}

interface DbError {
  code?: string;
  hint?: string;
}

interface ImportStudentsResult {
  import_id: string;
  results: ImportStudentsResponse['results'];
}

/** Só `code` e `hint` (fixos, sem dado digitado). `message` e `details` nunca são lidos. */
function sendDbError(request: FastifyRequest, reply: FastifyReply, error: DbError) {
  const code = error.code ?? null;
  const hint = error.hint && /^[a-z_]{1,40}$/.test(error.hint) ? error.hint : null;
  request.log.warn({ code, hint }, 'import_students_failed');
  if (code === '42501') return reply.code(403).send({ error: 'forbidden' });
  if (hint === 'import_too_many_rows') return reply.code(400).send({ error: hint });
  if (hint === 'import_invalid' || hint === 'import_empty') {
    return reply.code(400).send({ error: 'invalid_request' });
  }
  return reply.code(500).send({ error: 'unknown' });
}

function toRpcRow(row: ImportStudentsRequest['rows'][number]) {
  return {
    line: row.line,
    name: row.name,
    guardian_name: row.guardianName,
    guardian_phone: row.guardianPhone,
    class_group_id: row.classGroupId,
    birth_date: row.birthDate,
  };
}

/**
 * Importação de alunos. O app lê o arquivo no aparelho e manda só as linhas; aqui elas são
 * validadas de novo e gravadas pelo import_students, com o token do usuário (RLS).
 */
export async function importRoutes(app: FastifyInstance) {
  app.post('/imports/students', { bodyLimit: BODY_LIMIT }, async (request, reply) => {
    authedUser(request);
    const parsed = importStudentsRequestSchema(todayInSaoPaulo()).safeParse(request.body);
    if (!parsed.success) {
      // Só os caminhos dos campos com problema, nunca os valores.
      request.log.info(
        { issues: parsed.error.issues.slice(0, 5).map((issue) => issue.path.join('.')) },
        'import_students_invalid',
      );
      return reply.code(400).send({ error: 'invalid_request' });
    }
    const body = parsed.data;

    const { data, error } = await request.supabase!.rpc('import_students', {
      p_school_id: body.schoolId,
      p_source: body.source,
      p_rows: body.rows.map(toRpcRow),
      p_rejected: body.rejected,
    });
    if (error) return sendDbError(request, reply, error);

    const result = data as ImportStudentsResult;
    const response: ImportStudentsResponse = {
      importId: result.import_id,
      results: result.results,
    };
    return response;
  });
}
