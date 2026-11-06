import { fireEvent, screen, waitFor, within } from 'expo-router/testing-library';
import { useLayoutMode } from '../src/frame/useLayoutMode';
import { isSearchShortcut } from '../src/search/searchContext';
import { renderApp } from '../test/renderApp';
import { supabaseMock } from '../test/supabaseMock';

jest.mock('../src/lib/supabase');
jest.mock('../src/frame/useLayoutMode', () => ({ useLayoutMode: jest.fn(() => 'narrow') }));

const {
  mockHideGuardians,
  mockReset,
  mockSession,
  mockSetClassGroups,
  mockSetSchool,
  mockSetSession,
  mockSetStudents,
} = supabaseMock;

beforeEach(() => {
  mockReset();
  mockSetSession(mockSession());
  mockSetSchool({ id: 'escola-a', name: 'Escolinha Bola de Ouro' });
  mockSetClassGroups([
    { id: 'sub9', name: 'Sub-9 manhã', weekdays: [2, 4], start_time: '08:00', end_time: '09:00' },
    { id: 'sub13', name: 'Sub-13 noite', weekdays: [1, 3], start_time: '18:30', end_time: '19:30' },
  ]);
  mockSetStudents([
    {
      id: 'joao',
      name: 'João Silva',
      guardian: { name: 'Carla Lima', phone: '+5512991110001' },
      classGroupIds: ['sub13'],
    },
    {
      id: 'ana',
      name: 'Ana Souza',
      guardian: { name: 'Márcia Souza', phone: '+5512991110002' },
      classGroupIds: ['sub9', 'sub13'],
    },
  ]);
});

afterEach(() => jest.mocked(useLayoutMode).mockReturnValue('narrow'));

/** Ids dos resultados, na ordem da tela. */
function resultIds() {
  return within(screen.getByTestId('search-results'))
    .getAllByRole('button')
    .map((row) => String(row.props.testID).replace('search-result-', ''));
}

describe('Busca no celular (tela cheia)', () => {
  async function openSearch() {
    const app = await renderApp('/');
    await fireEvent.press(await screen.findByRole('button', { name: 'Buscar aluno ou turma' }));
    expect(await screen.findByRole('header', { name: 'Buscar' })).toBeOnTheScreen();
    expect(app.getPathname()).toBe('/busca');
    return app;
  }

  it('o campo do topo do início abre a busca; acha aluno sem acento nem maiúsculas', async () => {
    await openSearch();
    await fireEvent.changeText(screen.getByLabelText('Buscar aluno ou turma'), 'JOAO');
    await waitFor(() => expect(resultIds()).toEqual(['student-joao']));
    expect(
      screen.getByRole('button', { name: 'João Silva, Aluno, Sub-13 noite' }),
    ).toBeOnTheScreen();
  });

  it('acha turma ("T") e aluno pelo nome do responsável, sem citar isso no campo', async () => {
    await openSearch();
    await fireEvent.changeText(screen.getByLabelText('Buscar aluno ou turma'), 'sub-9');
    await waitFor(() => expect(resultIds()).toEqual(['classGroup-sub9']));
    expect(
      screen.getByRole('button', { name: 'Sub-9 manhã, Turma, Ter e Qui, 8h às 9h' }),
    ).toBeOnTheScreen();

    await fireEvent.changeText(screen.getByLabelText('Buscar aluno ou turma'), 'marcia');
    await waitFor(() => expect(resultIds()).toEqual(['student-ana']));
    expect(screen.getByText('Resp.: Márcia Souza')).toBeOnTheScreen();
  });

  it('sem resultado: diz o que procurou', async () => {
    await openSearch();
    await fireEvent.changeText(screen.getByLabelText('Buscar aluno ou turma'), 'Zé Ninguém');
    expect(await screen.findByText('Nenhum aluno ou turma com "Zé Ninguém".')).toBeOnTheScreen();
  });

  it('tocar no resultado abre a tela do aluno', async () => {
    const app = await openSearch();
    await fireEvent.changeText(screen.getByLabelText('Buscar aluno ou turma'), 'ana');
    await fireEvent.press(await screen.findByTestId('search-result-student-ana'));
    await waitFor(() => expect(app.getPathname()).toBe('/alunos/ana'));
  });

  it('coach não lê responsáveis: não acha pelo responsável', async () => {
    mockSetSchool({ id: 'escola-a', name: 'Escolinha Bola de Ouro' }, 'coach');
    mockHideGuardians();
    await openSearch();
    await fireEvent.changeText(screen.getByLabelText('Buscar aluno ou turma'), 'carla');
    expect(await screen.findByText('Nenhum aluno ou turma com "carla".')).toBeOnTheScreen();
  });
});

describe('Busca na web larga (no topo)', () => {
  beforeEach(() => jest.mocked(useLayoutMode).mockReturnValue('wide'));

  async function typeOn(path: string, text: string) {
    const app = await renderApp(path);
    const field = await screen.findByLabelText('Buscar aluno ou turma');
    await fireEvent(field, 'focus');
    await fireEvent.changeText(field, text);
    return { app, field };
  }

  it('em qualquer tela: os resultados aparecem embaixo do campo', async () => {
    await typeOn('/alunos', 'si');
    const popover = await screen.findByTestId('search-popover');
    await waitFor(() => expect(within(popover).getAllByRole('button').length).toBeGreaterThan(0));
    expect(resultIds()).toEqual(['student-joao']);
  });

  it('setas escolhem e Enter abre; turma vai para a tela da turma', async () => {
    const { app, field } = await typeOn('/inicio', 's');
    // "s": primeiro os alunos pelo nome (Ana Souza, João Silva), depois as turmas.
    await waitFor(() =>
      expect(resultIds()).toEqual([
        'student-ana',
        'student-joao',
        'classGroup-sub13',
        'classGroup-sub9',
      ]),
    );
    for (let press = 0; press < 3; press++) {
      await fireEvent(field, 'keyPress', {
        nativeEvent: { key: 'ArrowDown' },
        preventDefault: jest.fn(),
      });
    }
    expect(screen.getByTestId('search-result-classGroup-sub9')).toBeSelected();
    await fireEvent(field, 'submitEditing');
    await waitFor(() => expect(app.getPathname()).toBe('/turmas/sub9'));
  });

  it('Esc limpa e fecha', async () => {
    const { field } = await typeOn('/inicio', 'ana');
    await screen.findByTestId('search-popover');
    await fireEvent(field, 'keyPress', {
      nativeEvent: { key: 'Escape' },
      preventDefault: jest.fn(),
    });
    expect(screen.queryByTestId('search-popover')).toBeNull();
    expect(field.props.value).toBe('');
  });
});

describe('Atalho', () => {
  it('Ctrl K e Cmd K; K sozinho não', () => {
    expect(isSearchShortcut({ key: 'k', ctrlKey: true, metaKey: false })).toBe(true);
    expect(isSearchShortcut({ key: 'K', ctrlKey: false, metaKey: true })).toBe(true);
    expect(isSearchShortcut({ key: 'k', ctrlKey: false, metaKey: false })).toBe(false);
    expect(isSearchShortcut({ key: 'j', ctrlKey: true, metaKey: false })).toBe(false);
  });
});
