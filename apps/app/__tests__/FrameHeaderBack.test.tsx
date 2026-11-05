import { Stack, useRouter } from 'expo-router';
import { fireEvent, renderRouter, screen } from 'expo-router/testing-library';
import { StyleSheet } from 'react-native';
import { Button, FrameHeader, Screen, Text } from '../src/components';
import { ThemeProvider } from '../src/theme';

function Home() {
  const router = useRouter();
  return (
    <Screen>
      <Text>Página inicial</Text>
      <Button label="Abrir interna" onPress={() => router.push('/turmas')} />
    </Screen>
  );
}

const onAction = jest.fn();

function Inner() {
  return (
    <Screen
      top={
        <FrameHeader
          title="Interna"
          actions={<Button label="Editar" variant="ghostOnFrame" onPress={onAction} />}
        />
      }
    >
      <Text>Conteúdo</Text>
    </Screen>
  );
}

function renderRoutes(initialUrl: string) {
  return renderRouter(
    {
      _layout: () => (
        <ThemeProvider>
          <Stack screenOptions={{ headerShown: false }} />
        </ThemeProvider>
      ),
      inicio: Home,
      turmas: Inner,
    },
    { initialUrl },
  );
}

beforeEach(() => onAction.mockClear());

describe('FrameHeader: voltar e ações', () => {
  it('seta "Voltar" com 44×44 e o título como cabeçalho', async () => {
    await renderRoutes('/turmas');

    const back = screen.getByRole('button', { name: 'Voltar' });
    const style = StyleSheet.flatten(back.props.style);
    expect(style.minWidth).toBeGreaterThanOrEqual(44);
    expect(style.minHeight).toBeGreaterThanOrEqual(44);
    expect(screen.getByRole('header', { name: 'Interna' })).toBeOnTheScreen();
  });

  it('volta para a tela anterior', async () => {
    const app = await renderRoutes('/inicio');
    await fireEvent.press(screen.getByRole('button', { name: 'Abrir interna' }));
    expect(app.getPathname()).toBe('/turmas');

    await fireEvent.press(screen.getByRole('button', { name: 'Voltar' }));
    expect(app.getPathname()).toBe('/inicio');
  });

  it('sem tela anterior (link aberto direto), vai para o início', async () => {
    const app = await renderRoutes('/turmas');

    await fireEvent.press(screen.getByRole('button', { name: 'Voltar' }));
    expect(app.getPathname()).toBe('/inicio');
    expect(screen.getByText('Página inicial')).toBeOnTheScreen();
  });

  it('as ações do topo têm área de toque e rótulo', async () => {
    await renderRoutes('/turmas');

    const action = screen.getByRole('button', { name: 'Editar' });
    expect(StyleSheet.flatten(action.props.style).minHeight).toBeGreaterThanOrEqual(44);
    await fireEvent.press(action);
    expect(onAction).toHaveBeenCalledTimes(1);
  });
});
