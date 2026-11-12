import { act, fireEvent, screen, within } from '@testing-library/react-native';
import { StyleSheet } from 'react-native';
import type { ClassGroup } from '../src/classGroups/api';
import { WeekScheduleCard, type WeekScheduleState } from '../src/home/WeekScheduleCard';
import { createTheme } from '../src/theme';
import { renderWithTheme } from '../test/renderWithTheme';

const mockPush = jest.fn();
jest.mock('expo-router', () => ({
  ...jest.requireActual('expo-router'),
  useRouter: () => ({ push: mockPush, navigate: mockPush, back: jest.fn() }),
}));

let mockNow = new Date('2026-11-12T21:30:00Z');
jest.mock('../src/lib/clock', () => ({ now: () => mockNow }));

const theme = createTheme('light');
const HOUR = theme.size.calendarHour;
const SP = 'America/Sao_Paulo';
const hidden = { includeHiddenElements: true };

function group(
  id: string,
  name: string,
  start: string,
  end: string,
  weekdays: number[],
  active = true,
): ClassGroup {
  return {
    id,
    school_id: 'escola-a',
    name,
    weekdays,
    start_time: `${start}:00`,
    end_time: `${end}:00`,
    category: null,
    capacity: null,
    active,
  };
}

const GROUPS = [
  group('sub9', 'Sub-9 manhã', '08:00', '09:00', [1, 3, 4]),
  group('sub13', 'Sub-13 noite', '18:00', '19:00', [2, 4]),
  group('fut7', 'Fut7 Sub-13', '18:00', '19:00', [4]),
  group('velha', 'Turma arquivada', '10:00', '11:00', [4], false),
];

async function renderCard(
  state: WeekScheduleState = { status: 'ready', groups: GROUPS },
  { width = 640, canCreate = true, at = mockNow } = {},
) {
  await renderWithTheme(
    <WeekScheduleCard
      state={state}
      timezone={SP}
      at={at}
      studentCounts={new Map([['sub9', 5]])}
      canCreate={canCreate}
    />,
  );
  const body = screen.getByTestId('week-body');
  await fireEvent(body, 'layout', { nativeEvent: { layout: { width, height: 400 } } });
}

const style = (testID: string) =>
  StyleSheet.flatten(screen.getByTestId(testID, hidden).props.style);

beforeEach(() => {
  mockPush.mockClear();
  // Quinta, 12 de novembro, 18h30 em São Paulo (no meio do Fut7 e do Sub-13).
  mockNow = new Date('2026-11-12T21:30:00Z');
});

describe('Treinos da semana: semana inteira', () => {
  it('cada turma no dia e no horário dela; a arquivada não aparece', async () => {
    await renderCard();
    expect(screen.getByTestId('week-grid')).toBeOnTheScreen();
    expect(screen.getByText('3 turmas · 9 a 15 de novembro')).toBeOnTheScreen();
    // Sub-9 na segunda, quarta e quinta; não na terça.
    for (const date of ['2026-11-09', '2026-11-11', '2026-11-12']) {
      expect(screen.getByTestId(`week-block-${date}-sub9`)).toBeOnTheScreen();
    }
    expect(screen.queryByTestId('week-block-2026-11-10-sub9')).toBeNull();
    expect(screen.queryByText('Turma arquivada')).toBeNull();
    // 8h no alto; 18h: 8h–9h (1 hora), faixa compacta 9h–18h e o bloco começa logo depois.
    expect(style('week-block-2026-11-09-sub9')).toMatchObject({
      top: theme.line.border,
      height: HOUR - 2 * theme.line.border,
    });
    const gap = theme.typography.caption.style.lineHeight! + 2 * theme.space[2];
    expect(style('week-block-2026-11-10-sub13').top).toBe(HOUR + gap + theme.line.border);
    expect(screen.getByText('Sem treinos das 9h às 18h', hidden)).toBeOnTheScreen();
  });

  it('duas turmas no mesmo horário ficam lado a lado, cada uma com metade da coluna', async () => {
    await renderCard();
    expect(style('week-block-2026-11-12-fut7')).toMatchObject({ left: '0%', width: '50%' });
    expect(style('week-block-2026-11-12-sub13')).toMatchObject({ left: '50%', width: '50%' });
    // Na terça, o Sub-13 está sozinho: coluna inteira.
    expect(style('week-block-2026-11-10-sub13')).toMatchObject({ left: '0%', width: '100%' });
  });

  it('o nome inteiro fica no rótulo do bloco, e o nome quebra por palavra em mais de uma linha', async () => {
    await renderCard();
    const block = screen.getByTestId('week-block-2026-11-12-fut7');
    expect(block).toHaveAccessibleName('Fut7 Sub-13, quinta-feira, 18h às 19h, 0 alunos');
    // 1 hora: o nome ganha 2 linhas, sem o horário (que já está no eixo).
    expect(within(block).getByText('Fut7 Sub-13').props.numberOfLines).toBe(2);
  });

  it('hoje marcado no cabeçalho e linha da hora atual só na coluna de hoje', async () => {
    await renderCard();
    expect(screen.getByLabelText('quinta-feira, 12 de novembro, hoje')).toBeOnTheScreen();
    const lines = screen.getAllByTestId('week-now', hidden);
    expect(lines).toHaveLength(1);
    expect(
      within(screen.getByTestId('week-day-2026-11-12')).getByTestId('week-now', hidden),
    ).toBeOnTheScreen();
  });

  it('hora fora da faixa (ou dentro da faixa compacta): sem linha', async () => {
    mockNow = new Date('2026-11-12T15:00:00Z'); // 12h em São Paulo, no meio da faixa compacta
    await renderCard();
    expect(screen.queryByTestId('week-now', hidden)).toBeNull();
  });

  it('todo bloco abre a turma, o de hoje também', async () => {
    await renderCard();
    await fireEvent.press(screen.getByTestId('week-block-2026-11-12-sub9'));
    expect(mockPush).toHaveBeenLastCalledWith({ pathname: '/turmas/[id]', params: { id: 'sub9' } });
    await fireEvent.press(screen.getByTestId('week-block-2026-11-09-sub9'));
    expect(mockPush).toHaveBeenCalledTimes(2);
  });

  it('"hoje" é o da escola: aparelho em outro fuso, perto da meia-noite', async () => {
    // 23h30 de quinta em São Paulo = 02h30 de sexta em UTC.
    mockNow = new Date('2026-11-13T02:30:00Z');
    await renderCard();
    expect(screen.getByLabelText('quinta-feira, 12 de novembro, hoje')).toBeOnTheScreen();
    expect(screen.queryByLabelText('sexta-feira, 13 de novembro, hoje')).toBeNull();
  });

  it('a linha da hora anda com o relógio', async () => {
    jest.useFakeTimers();
    try {
      mockNow = new Date('2026-11-12T11:00:00Z'); // 8h
      await renderCard();
      const before = style('week-now').top as number;
      mockNow = new Date('2026-11-12T11:30:00Z'); // 8h30
      await act(async () => {
        jest.advanceTimersByTime(60_000);
      });
      expect(style('week-now').top).toBe(before + HOUR / 2);
    } finally {
      jest.useRealTimers();
    }
  });
});

describe('Treinos da semana: um dia por vez', () => {
  it('coluna estreita: seletor de dia, abre em hoje e troca de dia', async () => {
    await renderCard(undefined, { width: 326 });
    expect(screen.queryByTestId('week-grid')).toBeNull();
    const today = screen.getByRole('tab', { name: 'quinta-feira, 12 de novembro, hoje' });
    expect(today).toBeSelected();
    expect(screen.getByTestId('week-block-2026-11-12-fut7')).toBeOnTheScreen();

    await fireEvent.press(screen.getByRole('tab', { name: 'terça-feira, 10 de novembro' }));
    expect(screen.getByRole('tab', { name: 'terça-feira, 10 de novembro' })).toBeSelected();
    expect(screen.getByTestId('week-block-2026-11-10-sub13')).toBeOnTheScreen();
    expect(screen.queryByTestId('week-block-2026-11-12-fut7')).toBeNull();

    await fireEvent.press(screen.getByRole('tab', { name: 'sexta-feira, 13 de novembro' }));
    expect(screen.getByText('Nenhum treino na sexta-feira.')).toBeOnTheScreen();
  });

  it('no dia, a faixa compacta vale só para as turmas daquele dia', async () => {
    await renderCard(undefined, { width: 326 });
    expect(screen.getByText('Sem treinos das 9h às 18h', hidden)).toBeOnTheScreen();
    await fireEvent.press(screen.getByRole('tab', { name: 'terça-feira, 10 de novembro' }));
    expect(screen.queryByTestId('week-gap', hidden)).toBeNull();
  });

  it('semana com sobreposição demais para a largura cai para um dia por vez', async () => {
    // 8 faixas (quinta com 2) a 60 px + o gutter de 40 = 520: cabe em 560, não em 500.
    await renderCard(undefined, { width: 560 });
    expect(screen.getByTestId('week-grid')).toBeOnTheScreen();
    await fireEvent(screen.getByTestId('week-body'), 'layout', {
      nativeEvent: { layout: { width: 500, height: 400 } },
    });
    expect(screen.getByTestId('week-day-view')).toBeOnTheScreen();
  });
});

describe('Treinos da semana: estados', () => {
  it('carregando', async () => {
    await renderCard({ status: 'loading' });
    expect(screen.getByLabelText('Carregando os treinos da semana')).toBeOnTheScreen();
  });

  it('erro com Tentar de novo', async () => {
    const onRetry = jest.fn();
    await renderCard({ status: 'error', message: 'Sem conexão.', onRetry });
    expect(screen.getByText('Sem conexão.')).toBeOnTheScreen();
    await fireEvent.press(
      screen.getByRole('button', { name: 'Tentar carregar os treinos da semana de novo' }),
    );
    expect(onRetry).toHaveBeenCalled();
  });

  it('vazio: dono vê "Nova turma"', async () => {
    await renderCard({ status: 'ready', groups: [GROUPS[3]!] });
    expect(screen.getByText('Nenhuma turma ainda.')).toBeOnTheScreen();
    await fireEvent.press(screen.getByRole('button', { name: 'Nova turma' }));
    expect(mockPush).toHaveBeenCalledWith('/turmas/nova');
  });

  it('vazio: o treinador não vê "Nova turma"', async () => {
    await renderCard({ status: 'ready', groups: [] }, { canCreate: false });
    expect(screen.getByText('Nenhuma turma ainda.')).toBeOnTheScreen();
    expect(screen.queryByRole('button', { name: 'Nova turma' })).toBeNull();
  });
});
