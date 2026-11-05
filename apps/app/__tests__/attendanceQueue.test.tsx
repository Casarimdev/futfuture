import { act, render } from '@testing-library/react-native';
import type { QueuedAttendance } from '@futfuture/shared';
import { Text } from 'react-native';
import {
  AttendanceQueueProvider,
  RETRY_INTERVAL_MS,
  useAttendanceQueue,
} from '../src/attendance/AttendanceQueueProvider';
import type { SaveResponse } from '../src/attendance/api';
import { createAttendanceQueue } from '../src/attendance/queue';
import {
  clearAttendanceStorage,
  readCache,
  readQueue,
  readRefusals,
  updateCache,
  writeCache,
  writeQueue,
} from '../src/attendance/storage';
import { supabaseMock } from '../test/supabaseMock';

jest.mock('../src/lib/supabase');

const USER = 'usuario-1';
jest.mock('../src/auth/AuthProvider', () => ({
  useAuth: () => ({ session: { user: { id: 'usuario-1' } } }),
}));

const { mockFailAttendance, mockReset, mockSetClassGroups, mockSetStudents, supabase } =
  supabaseMock;

function item(id: string, classGroupId = 'sub9', date = '2026-11-04'): QueuedAttendance {
  return { id, classGroupId, date, entries: [{ studentId: 'ana', status: 'present' }] };
}

const saved: SaveResponse = {
  data: { results: [{ student_id: 'ana', status: 'saved' }] },
  error: null,
  status: 200,
};
const network: SaveResponse = { data: null, error: { code: '' }, status: 0 };

beforeEach(async () => {
  await clearAttendanceStorage(USER);
  mockReset();
});

describe('fila da chamada', () => {
  it.each([
    ['sem internet', network],
    ['servidor fora', { data: null, error: { code: 'XX000' }, status: 500 }],
    ['sessão expirada', { data: null, error: { code: 'PGRST303' }, status: 401 }],
    ['tempo esgotado', { data: null, error: { code: '' }, status: 408 }],
  ] as const)('%s: continua na fila, sem aviso', async (_label, response) => {
    const send = jest.fn(async () => response as SaveResponse);
    const queue = createAttendanceQueue(USER, send);
    expect(await queue.save(item('1'))).toEqual({ kind: 'queued' });
    expect((await readQueue(USER)).map((queued) => queued.id)).toEqual(['1']);
    expect(await readRefusals(USER)).toEqual([]);
  });

  it('recusa de regra: sai da fila; o aviso só aparece se não foi a tela que salvou', async () => {
    const send = jest.fn(async (): Promise<SaveResponse> => ({
      data: null,
      error: { code: 'P0001', hint: 'session_cancelled' },
      status: 400,
    }));
    const queue = createAttendanceQueue(USER, send);
    // A tela que salvou mostra o erro na hora: sem aviso.
    expect(await queue.save(item('1'))).toEqual({ kind: 'refused', code: 'session_cancelled' });
    expect(await readRefusals(USER)).toEqual([]);

    // Da fila, depois (o app tinha fechado): vira aviso.
    await writeQueue(USER, [item('2')]);
    await queue.flush();
    expect(await readQueue(USER)).toEqual([]);
    expect(await readRefusals(USER)).toEqual([
      {
        id: '2',
        classGroupId: 'sub9',
        date: '2026-11-04',
        code: 'session_cancelled',
        students: [],
      },
    ]);
  });

  it('envia em ordem e para no primeiro que não chega', async () => {
    await writeQueue(USER, [item('1', 'a'), item('2', 'b'), item('3', 'c')]);
    const send = jest
      .fn<Promise<SaveResponse>, [string, string, QueuedAttendance['entries']]>()
      .mockResolvedValueOnce(saved)
      .mockResolvedValueOnce(network);
    await createAttendanceQueue(USER, send).flush();
    expect(send.mock.calls.map(([classGroupId]) => classGroupId)).toEqual(['a', 'b']);
    expect((await readQueue(USER)).map((queued) => queued.id)).toEqual(['2', '3']);
  });

  it('salvar de novo a mesma turma e dia substitui a pendente', async () => {
    const queue = createAttendanceQueue(USER, async () => network);
    await queue.save(item('1'));
    await queue.save(item('2'));
    expect((await readQueue(USER)).map((queued) => queued.id)).toEqual(['2']);
  });
});

describe('armazenamento', () => {
  it('ler enquanto grava nunca devolve vazio nem perde o que estava guardado', async () => {
    const roster = { classGroupName: 'Sub-9', students: [{ id: 'ana', name: 'Ana' }] };
    await writeCache(USER, { classGroups: [], rosters: { sub9: roster } });
    const reads = await Promise.all(
      Array.from({ length: 10 }, (_, index) =>
        index % 2 === 0
          ? updateCache(USER, (cache) => ({ ...cache, classGroups: [] })).then(() => null)
          : readCache(USER),
      ),
    );
    for (const cache of reads) if (cache) expect(cache.rosters.sub9).toEqual(roster);
    expect((await readCache(USER)).rosters.sub9).toEqual(roster);
  });
});

describe('tentativas automáticas', () => {
  beforeEach(() => {
    jest.useFakeTimers({ doNotFake: ['nextTick', 'queueMicrotask', 'setImmediate'] });
  });

  afterEach(() => {
    jest.useRealTimers();
  });

  function Pending() {
    const { pending } = useAttendanceQueue();
    return <Text>{`pendentes: ${pending.length}`}</Text>;
  }

  async function settle() {
    for (let i = 0; i < 20; i++) await act(async () => undefined);
  }

  function saveCalls() {
    return supabase.rpc.mock.calls.filter(([fn]) => fn === 'save_attendance').length;
  }

  it('tenta ao abrir e a cada 30 s enquanto houver pendência; depois para', async () => {
    mockSetClassGroups([{ id: 'sub9', name: 'Sub-9' }]);
    mockSetStudents([{ id: 'ana', name: 'Ana', classGroupIds: ['sub9'] }]);
    await writeQueue(USER, [item('1')]);
    mockFailAttendance('network');

    const screen = await render(
      <AttendanceQueueProvider>
        <Pending />
      </AttendanceQueueProvider>,
    );
    await settle();
    expect(saveCalls()).toBe(1);
    expect(screen.getByText('pendentes: 1')).toBeOnTheScreen();

    await act(async () => {
      jest.advanceTimersByTime(RETRY_INTERVAL_MS - 1);
    });
    await settle();
    expect(saveCalls()).toBe(1);
    await act(async () => {
      jest.advanceTimersByTime(1);
    });
    await settle();
    expect(saveCalls()).toBe(2);

    // A internet volta: a próxima tentativa envia e a fila esvazia.
    mockFailAttendance(null);
    await act(async () => {
      jest.advanceTimersByTime(RETRY_INTERVAL_MS);
    });
    await settle();
    expect(saveCalls()).toBe(3);
    expect(screen.getByText('pendentes: 0')).toBeOnTheScreen();
    expect(await readQueue(USER)).toEqual([]);

    // Sem pendência, não tenta mais.
    await act(async () => {
      jest.advanceTimersByTime(RETRY_INTERVAL_MS * 3);
    });
    await settle();
    expect(saveCalls()).toBe(3);
  });
});
