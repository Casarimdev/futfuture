import { fireEvent, screen, within } from 'expo-router/testing-library';
import { renderApp } from '../test/renderApp';
import { supabaseMock } from '../test/supabaseMock';

jest.mock('../src/lib/supabase');

beforeEach(() => supabaseMock.mockReset());

describe('/dev/telas (só desenvolvimento, sem login)', () => {
  it('mostra o início com dados fictícios numa moldura de celular, sem ler o banco', async () => {
    await renderApp('/dev/telas?tela=inicio&largura=390');
    const frame = await screen.findByTestId('dev-screen-frame');
    expect(within(frame).getByTestId('summary-carousel')).toBeOnTheScreen();
    expect(await within(frame).findByTestId('missing-aluno-4')).toBeOnTheScreen();
    expect(supabaseMock.supabase.rpc).not.toHaveBeenCalled();
  });

  it('troca para a lista de alunos no computador', async () => {
    await renderApp('/dev/telas?tela=inicio&largura=390');
    await fireEvent.press(await screen.findByRole('link', { name: 'Alunos · 1440' }));
    const frame = await screen.findByTestId('dev-screen-frame');
    expect(await within(frame).findByTestId('students-list-header')).toBeOnTheScreen();
    expect(within(frame).getByText('Maria Eduarda Figueiredo Albuquerque')).toBeOnTheScreen();
  });

  it.each(['390', '768', '1440'])(
    'em %s px, o painel dos sumidos abre com a lista inteira (o caso da tarefa 31)',
    async (largura) => {
      await renderApp(`/dev/telas?tela=inicio&largura=${largura}`);
      const frame = await screen.findByTestId('dev-screen-frame');
      await fireEvent.press(
        await within(frame).findByRole('button', { name: 'Mandar mensagem aos pais' }),
      );
      const panel = await screen.findByTestId('whatsapp-panel');
      expect(
        await within(panel).findByRole('button', {
          name: 'Mandar mensagem para o responsável de Maria Eduarda Figueiredo Albuquerque',
        }),
      ).toBeOnTheScreen();
      expect(within(panel).getAllByRole('button', { name: /^Mandar mensagem para/ })).toHaveLength(
        8,
      );
    },
  );
});
