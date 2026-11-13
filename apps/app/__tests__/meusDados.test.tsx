import { NETWORK_ERROR_MESSAGE } from '@futfuture/shared';
import { act, fireEvent, screen, waitFor, within } from 'expo-router/testing-library';
import { router } from 'expo-router';
import { useLayoutMode } from '../src/frame/useLayoutMode';
import { renderApp } from '../test/renderApp';
import { supabaseMock } from '../test/supabaseMock';

jest.mock('../src/lib/supabase');
jest.mock('../src/frame/useLayoutMode', () => ({ useLayoutMode: jest.fn(() => 'narrow') }));

const {
  mockFailSchoolCheck,
  mockGetSelfMember,
  mockReset,
  mockSession,
  mockSetMemberRows,
  mockSetSession,
  supabase,
} = supabaseMock;

const school = { id: 'escola-a', name: 'Escolinha Bola de Ouro', city: 'Taubaté' };

function setup(
  role: 'owner' | 'admin' | 'coach',
  names = { full_name: 'Leonardo Souza', nickname: null as string | null },
) {
  mockReset();
  mockSetSession(mockSession('treinador@escolinha.test'));
  mockSetMemberRows([{ id: 'membro-leo', school_id: school.id, role, schools: school, ...names }]);
}

beforeEach(() => setup('coach'));
afterEach(() => {
  jest.mocked(useLayoutMode).mockReturnValue('narrow');
  jest.restoreAllMocks();
});

async function openMyData() {
  const app = await renderApp('/inicio');
  await screen.findByTestId('screen-content');
  await fireEvent.press(await screen.findByRole('button', { name: 'Meus dados' }));
  await screen.findByTestId('my-data');
  return app;
}

async function save() {
  await fireEvent.press(screen.getByRole('button', { name: 'Salvar' }));
}

describe('Meus dados', () => {
  it('o treinador abre pelo início, vê o próprio nome e muda o apelido', async () => {
    const app = await openMyData();
    expect(app.getPathname()).toBe('/meus-dados');
    expect(screen.getByText('Você entra com treinador@escolinha.test.')).toBeOnTheScreen();
    expect(screen.getByLabelText('Nome completo')).toHaveDisplayValue('Leonardo Souza');
    expect(screen.getByLabelText('Apelido (opcional)')).toHaveDisplayValue('');

    await fireEvent.changeText(screen.getByLabelText('Apelido (opcional)'), '  Prof.  Léo ');
    await save();

    expect(await screen.findByText('Salvo.')).toBeOnTheScreen();
    expect(supabase.rpc).toHaveBeenCalledWith('set_member_name', {
      p_member_id: 'membro-leo',
      p_full_name: 'Leonardo Souza',
      p_nickname: 'Prof. Léo',
    });
    // O campo mostra o que ficou gravado, sem os espaços a mais.
    expect(screen.getByLabelText('Apelido (opcional)')).toHaveDisplayValue('Prof. Léo');
    expect(mockGetSelfMember()).toMatchObject({ nickname: 'Prof. Léo' });

    // Mexeu de novo: o "Salvo." some até salvar de novo.
    await fireEvent.changeText(screen.getByLabelText('Apelido (opcional)'), 'Léo');
    expect(screen.queryByText('Salvo.')).toBeNull();
  });

  it('membro antigo sem nome: campos vazios; nome de uma palavra não chama o servidor', async () => {
    setup('admin', { full_name: null as unknown as string, nickname: null });
    await openMyData();
    expect(screen.getByLabelText('Nome completo')).toHaveDisplayValue('');
    await save();
    expect(screen.getByText('Digite o nome completo.')).toBeOnTheScreen();
    await fireEvent.changeText(screen.getByLabelText('Nome completo'), 'Carla');
    await save();
    expect(screen.getByText('Digite nome e sobrenome.')).toBeOnTheScreen();
    expect(supabase.rpc).not.toHaveBeenCalledWith('set_member_name', expect.anything());
  });

  it('sem internet ao salvar: avisa e mantém o que foi digitado', async () => {
    await openMyData();
    await fireEvent.changeText(screen.getByLabelText('Apelido (opcional)'), 'Prof. Léo');
    supabase.rpc.mockResolvedValueOnce({ data: null, error: supabaseMock.networkError, status: 0 });
    await save();
    expect(await screen.findByText(NETWORK_ERROR_MESSAGE)).toBeOnTheScreen();
    expect(screen.queryByText('Salvo.')).toBeNull();
    expect(screen.getByLabelText('Apelido (opcional)')).toHaveDisplayValue('Prof. Léo');
  });

  it('o banco recusa o apelido: o erro vai no campo', async () => {
    await openMyData();
    await fireEvent.changeText(screen.getByLabelText('Apelido (opcional)'), 'Prof. Léo');
    supabase.rpc.mockResolvedValueOnce({
      data: null,
      error: { message: '', details: '', hint: 'member_nickname_too_long', code: '22023' },
      status: 400,
    });
    await save();
    expect(await screen.findByText('O apelido pode ter até 30 letras.')).toBeOnTheScreen();
  });

  it('sem internet ao abrir: tenta de novo', async () => {
    await renderApp('/inicio');
    await screen.findByTestId('screen-content');
    mockFailSchoolCheck();
    await act(async () => router.push('/meus-dados'));
    expect(await screen.findByText(/Confira sua internet/)).toBeOnTheScreen();
    mockFailSchoolCheck(false);
    await fireEvent.press(screen.getByRole('button', { name: 'Tentar de novo' }));
    expect(await screen.findByTestId('my-data')).toBeOnTheScreen();
  });

  it('no computador, "Meus dados" fica no menu da conta', async () => {
    jest.mocked(useLayoutMode).mockReturnValue('wide');
    const app = await renderApp('/inicio');
    await fireEvent.press(await screen.findByTestId('school-card'));
    const menu = await screen.findByTestId('school-menu');
    expect(
      within(menu)
        .getAllByRole('button')
        .map((b) => b.props.accessibilityLabel),
    ).toEqual(['Meus dados', 'Sair da conta']);
    await fireEvent.press(within(menu).getByRole('button', { name: 'Meus dados' }));
    await waitFor(() => expect(app.getPathname()).toBe('/meus-dados'));
  });
});
