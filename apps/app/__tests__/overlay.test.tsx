import { fireEvent, screen, waitFor, within } from 'expo-router/testing-library';
import { render } from '@testing-library/react-native';
import { StyleSheet } from 'react-native';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import { FrameHeader, Popover, Text } from '../src/components';
import { OverlayHost } from '../src/components/Overlay';
import { useLayoutMode } from '../src/frame/useLayoutMode';
import { ThemeProvider } from '../src/theme';
import { renderApp } from '../test/renderApp';
import { supabaseMock } from '../test/supabaseMock';

jest.mock('../src/lib/supabase');

const hidden = { includeHiddenElements: true };
jest.mock('../src/frame/useLayoutMode', () => ({ useLayoutMode: jest.fn(() => 'wide') }));

const {
  mockReset,
  mockSession,
  mockSetAttendance,
  mockSetClassGroups,
  mockSetSchool,
  mockSetSession,
  mockSetSessions,
  mockSetStudents,
} = supabaseMock;

beforeEach(() => {
  jest.mocked(useLayoutMode).mockReturnValue('wide');
  mockReset();
  mockSetSession(mockSession());
  mockSetSchool({ id: 'escola-a', name: 'Escolinha Bola de Ouro' });
  mockSetClassGroups([{ id: 'sub9', name: 'Sub-9 manhã', start_time: '08:00:00' }]);
  mockSetStudents([{ id: 'ana', name: 'Ana Clara Lima', classGroupIds: ['sub9'] }]);
  mockSetSessions([
    { id: 'm1', class_group_id: 'sub9', date: '2026-10-28' },
    { id: 'm2', class_group_id: 'sub9', date: '2026-10-30' },
  ]);
  mockSetAttendance([
    { session_id: 'm1', student_id: 'ana', status: 'absent' },
    { session_id: 'm2', student_id: 'ana', status: 'absent' },
  ]);
});

/** O balão está na camada de cima (fora do topo e dos cartões)? */
function inOverlay(testID: string) {
  return within(screen.getByTestId('overlay-host')).getByTestId(testID);
}

describe('Camada de sobreposição (web larga)', () => {
  it('resultados da busca ficam na camada de cima e fecham ao clicar fora', async () => {
    await renderApp('/inicio');
    const field = await screen.findByLabelText('Buscar aluno ou turma');
    await fireEvent(field, 'focus');
    await fireEvent.changeText(field, 'ana');
    await waitFor(() => expect(inOverlay('search-popover')).toBeOnTheScreen());
    // O primeiro resultado recebe o toque (nada por cima dele).
    expect(
      within(inOverlay('search-popover')).getByTestId('search-result-student-ana'),
    ).toBeOnTheScreen();
    await fireEvent.press(screen.getByTestId('search-popover-backdrop', hidden));
    expect(screen.queryByTestId('search-popover')).toBeNull();
  });

  it('o balão de avisos (sininho) fica na camada de cima', async () => {
    await renderApp('/inicio');
    await fireEvent.press(await screen.findByRole('button', { name: 'Avisos' }));
    expect(inOverlay('notifications-popover')).toBeOnTheScreen();
    await fireEvent.press(screen.getByTestId('notifications-popover-backdrop', hidden));
    expect(screen.queryByTestId('notifications-popover')).toBeNull();
  });

  it('o menu do cartão da escola fica na camada de cima', async () => {
    await renderApp('/inicio');
    await fireEvent.press(await screen.findByTestId('school-card'));
    expect(inOverlay('school-menu')).toBeOnTheScreen();
  });

  it('a lista de mensagens aos pais fica na camada de cima', async () => {
    await renderApp('/inicio');
    await fireEvent.press(await screen.findByRole('button', { name: 'Mandar mensagem aos pais' }));
    expect(inOverlay('whatsapp-panel')).toBeOnTheScreen();
    await fireEvent.press(screen.getByTestId('whatsapp-panel-backdrop', hidden));
    expect(screen.queryByTestId('whatsapp-panel')).toBeNull();
  });
});

describe('Painéis em tela cheia no celular', () => {
  const metrics = {
    frame: { x: 0, y: 0, width: 390, height: 844 },
    insets: { top: 47, bottom: 34, left: 0, right: 0 },
  };

  it('ficam dentro da área segura: abaixo da barra de status e acima da barra de gestos', async () => {
    await render(
      <SafeAreaProvider initialMetrics={metrics}>
        <ThemeProvider>
          <OverlayHost>
            <Popover
              visible
              onClose={jest.fn()}
              fullScreen
              accessibilityLabel="Painel"
              testID="painel"
            >
              <Text>Conteúdo</Text>
            </Popover>
          </OverlayHost>
        </ThemeProvider>
      </SafeAreaProvider>,
    );
    const style = StyleSheet.flatten(screen.getByTestId('painel').props.style);
    expect(style).toMatchObject({ paddingTop: 47, paddingBottom: 34 });
  });

  it('a lista de mensagens aos pais abre em tela cheia, com título e Fechar no topo', async () => {
    jest.mocked(useLayoutMode).mockReturnValue('narrow');
    await renderApp('/inicio');
    await fireEvent.press(await screen.findByRole('button', { name: 'Mandar mensagem aos pais' }));
    const panel = inOverlay('whatsapp-panel');
    const header = within(panel).getByTestId('whatsapp-panel-header');
    expect(within(header).getByRole('header', { name: 'Sumidos dos treinos' })).toBeOnTheScreen();
    expect(within(header).getByRole('button', { name: 'Fechar' })).toBeOnTheScreen();
    await fireEvent.press(within(header).getByRole('button', { name: 'Fechar' }));
    expect(screen.queryByTestId('whatsapp-panel')).toBeNull();
  });

  it('o topo das telas (inclusive a busca em tela cheia) fica abaixo do relógio', async () => {
    await render(
      <SafeAreaProvider initialMetrics={metrics}>
        <ThemeProvider>
          <FrameHeader title="Buscar" fallbackHref="/inicio" back={false} />
        </ThemeProvider>
      </SafeAreaProvider>,
    );
    expect(StyleSheet.flatten(screen.getByTestId('frame-header-safe').props.style).paddingTop).toBe(
      47,
    );
  });

  it('a busca em tela cheia usa esse topo', async () => {
    jest.mocked(useLayoutMode).mockReturnValue('narrow');
    await renderApp('/inicio');
    // Link direto ainda cai no início (tarefa 21): abre pelo campo do topo, como a pessoa faz.
    await fireEvent.press(await screen.findByRole('button', { name: 'Buscar aluno ou turma' }));
    await screen.findByRole('header', { name: 'Buscar' });
    const header = screen.getByTestId('frame-header');
    expect(within(header).getByTestId('frame-header-safe')).toBeOnTheScreen();
    expect(within(header).getByRole('header', { name: 'Buscar' })).toBeOnTheScreen();
  });
});
