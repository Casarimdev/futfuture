import { enqueueAttendance, isRuleRefusal, type QueuedAttendance } from '@futfuture/shared';
import { saveAttendance, type SaveResponse } from './api';
import {
  readQueue,
  rememberSavedStatuses,
  updateRefusals,
  writeQueue,
  type StoredRefusal,
} from './storage';

/** O que aconteceu com uma chamada da fila. */
export type SendOutcome =
  /** Chegou ao banco. `refused`: alunos que o banco recusou (os outros foram salvos). */
  | { kind: 'sent'; refused: { studentId: string; code?: string }[] }
  /** Não chegou (sem internet, servidor fora, sessão expirada): continua na fila. */
  | { kind: 'queued' }
  /** O banco recusou a chamada inteira por regra (ex.: treino cancelado): saiu da fila. */
  | { kind: 'refused'; code: string };

type Send = (
  classGroupId: string,
  date: string,
  entries: QueuedAttendance['entries'],
) => Promise<SaveResponse>;

function randomId(): string {
  return `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`;
}

/** Nova chamada para a fila, com um id próprio desta versão. */
export function newQueuedAttendance(
  classGroupId: string,
  date: string,
  entries: QueuedAttendance['entries'],
): QueuedAttendance {
  return { id: randomId(), classGroupId, date, entries };
}

/**
 * Fila de chamadas do usuário no aparelho. Uma operação por vez (salvar, enviar), sempre lendo
 * e gravando o armazenamento: a fila sobrevive a fechar o app. O envio é idempotente no banco
 * (turma + dia + aluno), então reenviar depois de uma resposta perdida não duplica.
 *
 * Só sai da fila o que chegou ao banco ou foi recusado por regra (`isRuleRefusal`). Rede, 5xx,
 * tempo esgotado e sessão expirada mantêm a chamada para a próxima tentativa.
 */
export function createAttendanceQueue(userId: string, send: Send = saveAttendance) {
  let chain: Promise<unknown> = Promise.resolve();

  function exclusive<T>(task: () => Promise<T>): Promise<T> {
    const next = chain.then(task);
    chain = next.catch(() => undefined);
    return next;
  }

  async function addRefusal(item: QueuedAttendance, outcome: SendOutcome) {
    const refusal: StoredRefusal | null =
      outcome.kind === 'refused'
        ? {
            id: item.id,
            classGroupId: item.classGroupId,
            date: item.date,
            code: outcome.code,
            students: [],
          }
        : outcome.kind === 'sent' && outcome.refused.length > 0
          ? {
              id: item.id,
              classGroupId: item.classGroupId,
              date: item.date,
              students: outcome.refused,
            }
          : null;
    if (refusal) await updateRefusals(userId, (refusals) => [...refusals, refusal]);
  }

  /**
   * Envia a fila em ordem. Para no primeiro envio que não chega (o resto também não chegaria).
   * Recusas viram aviso, menos a de `directId`: essa a tela que salvou mostra na hora.
   */
  async function sendAll(directId?: string): Promise<Map<string, SendOutcome>> {
    const outcomes = new Map<string, SendOutcome>();
    let queue = await readQueue(userId);
    for (const item of [...queue]) {
      const response = await send(item.classGroupId, item.date, item.entries);
      let outcome: SendOutcome;
      if (response.error) {
        if (!isRuleRefusal(response.error, response.status)) {
          for (const left of queue) outcomes.set(left.id, { kind: 'queued' });
          break;
        }
        outcome = { kind: 'refused', code: response.error.hint || 'permission_denied' };
      } else {
        const refused = (response.data?.results ?? [])
          .filter((result) => result.status === 'error')
          .map((result) => ({ studentId: result.student_id, code: result.code }));
        outcome = { kind: 'sent', refused };
        // O que chegou passa a ser o status conhecido do servidor, para abrir certo sem internet.
        const refusedIds = new Set(refused.map((student) => student.studentId));
        await rememberSavedStatuses(
          userId,
          item.classGroupId,
          item.date,
          item.entries.filter((entry) => !refusedIds.has(entry.studentId)),
        );
      }
      queue = queue.filter((queued) => queued.id !== item.id);
      await writeQueue(userId, queue);
      if (item.id !== directId) await addRefusal(item, outcome);
      outcomes.set(item.id, outcome);
    }
    return outcomes;
  }

  return {
    /** Tenta enviar tudo o que está na fila. */
    flush(): Promise<void> {
      return exclusive(async () => {
        await sendAll();
      });
    },

    /**
     * Guarda a chamada na fila (substituindo uma pendente da mesma turma e dia) e já tenta
     * enviar, depois das que estavam antes dela.
     */
    save(item: QueuedAttendance): Promise<SendOutcome> {
      return exclusive(async () => {
        await writeQueue(userId, enqueueAttendance(await readQueue(userId), item));
        const outcomes = await sendAll(item.id);
        return outcomes.get(item.id) ?? { kind: 'queued' };
      });
    },
  };
}

export type AttendanceQueue = ReturnType<typeof createAttendanceQueue>;
