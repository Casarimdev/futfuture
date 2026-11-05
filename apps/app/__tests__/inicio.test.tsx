import { fireEvent, screen } from 'expo-router/testing-library';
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

  it('Turmas, Alunos e Chamada abrem as telas; os outros atalhos seguem como ainda não disponíveis', async () => {
    const app = await renderApp('/');
    await screen.findByText('Escolinha Bola de Ouro');

    const labels = ['Financeiro', 'Comunicados'];
    const rows = screen.getAllByLabelText(/, ainda não disponível$/);
    expect(rows.map((row) => row.props.accessibilityLabel)).toEqual(
      labels.map((label) => `${label}, ainda não disponível`),
    );
    for (const row of rows) {
      expect(row).toBeDisabled();
    }
    expect(screen.getAllByText('Em breve')).toHaveLength(labels.length);

    const classGroups = screen.getByRole('button', { name: 'Turmas' });
    expect(classGroups).toBeEnabled();
    await fireEvent.press(classGroups);
    expect(await screen.findByRole('header', { name: 'Turmas' })).toBeOnTheScreen();
    expect(app.getPathname()).toBe('/turmas');

    await fireEvent.press(screen.getByRole('button', { name: 'Voltar' }));
    await fireEvent.press(await screen.findByRole('button', { name: 'Alunos' }));
    expect(await screen.findByRole('header', { name: 'Alunos' })).toBeOnTheScreen();
    expect(app.getPathname()).toBe('/alunos');

    await fireEvent.press(screen.getByRole('button', { name: 'Voltar' }));
    await fireEvent.press(await screen.findByRole('button', { name: 'Chamada' }));
    expect(await screen.findByRole('header', { name: 'Chamada' })).toBeOnTheScreen();
    expect(app.getPathname()).toBe('/chamada');
  });
});
