import { act, screen } from 'expo-router/testing-library';
import { router } from 'expo-router';
import { renderApp } from '../test/renderApp';
import { supabaseMock } from '../test/supabaseMock';

jest.mock('../src/lib/supabase');

const school = { id: 'escola-a', name: 'Escolinha Bola de Ouro' };

async function openSettingsAs(role: 'owner' | 'admin' | 'coach') {
  supabaseMock.mockReset();
  supabaseMock.mockSetSession(supabaseMock.mockSession());
  supabaseMock.mockSetSchool(school, role);
  await renderApp('/inicio');
  await screen.findByTestId('screen-content');
  await act(async () => router.push('/configuracoes'));
}

describe('rota /configuracoes', () => {
  it.each(['admin', 'coach'] as const)('%s vê o aviso e nada é lido', async (role) => {
    await openSettingsAs(role);
    expect(
      await screen.findByText(
        'Só o dono da escola pode mudar a cor e o escudo da escola. Se precisar, fale com o dono.',
      ),
    ).toBeOnTheScreen();
    expect(supabaseMock.supabase.storage.from).not.toHaveBeenCalled();
  });

  it('owner abre a tela', async () => {
    await openSettingsAs('owner');
    expect(await screen.findByRole('header', { name: 'Cor da escola' })).toBeOnTheScreen();
  });
});
