import { screen } from 'expo-router/testing-library';
import { renderApp } from '../test/renderApp';
import { supabaseMock } from '../test/supabaseMock';

jest.mock('../src/lib/supabase');

const { mockReset, mockSession, mockSetSchool, mockSetSession } = supabaseMock;

beforeEach(() => {
  mockReset();
  mockSetSession(mockSession());
  mockSetSchool({ id: 'escola-a', name: 'Escolinha Bola de Ouro' });
});

describe('Início', () => {
  it('mostra o nome da escola', async () => {
    await renderApp('/');

    expect(await screen.findByRole('header', { name: 'Escolinha Bola de Ouro' })).toBeOnTheScreen();
  });

  it('mostra os atalhos do Modo Essencial, na ordem, como ainda não disponíveis', async () => {
    await renderApp('/');
    await screen.findByText('Escolinha Bola de Ouro');

    const labels = ['Turmas', 'Alunos', 'Chamada', 'Financeiro', 'Comunicados'];
    const rows = screen.getAllByLabelText(/, ainda não disponível$/);
    expect(rows.map((row) => row.props.accessibilityLabel)).toEqual(
      labels.map((label) => `${label}, ainda não disponível`),
    );
    for (const row of rows) {
      expect(row).toBeDisabled();
    }
    expect(screen.getAllByText('Em breve')).toHaveLength(labels.length);
  });
});
