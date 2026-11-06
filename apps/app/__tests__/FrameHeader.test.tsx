import { screen } from '@testing-library/react-native';
import { StyleSheet } from 'react-native';
import { Button, FrameHeader, Text } from '../src/components';
import { AUTH_TAGLINE, AuthFrame } from '../src/frame/AuthFrame';
import { useLayoutMode } from '../src/frame/useLayoutMode';
import { createTheme } from '../src/theme';
import { renderWithTheme } from '../test/renderWithTheme';

jest.mock('../src/frame/useLayoutMode', () => ({ useLayoutMode: jest.fn(() => 'narrow') }));

const theme = createTheme();
const hidden = { includeHiddenElements: true };

afterEach(() => jest.mocked(useLayoutMode).mockReturnValue('narrow'));

describe('FrameHeader', () => {
  it('na web larga: linhas de campo, busca, sininho, título e ações', async () => {
    jest.mocked(useLayoutMode).mockReturnValue('wide');
    await renderWithTheme(
      <FrameHeader
        back={false}
        eyebrow="Terça, 4 de novembro"
        title="Bom dia"
        actions={<Button label="Fazer chamada" variant="primaryOnFrame" onPress={jest.fn()} />}
      />,
    );
    expect(screen.getByTestId('field-lines', hidden)).toBeOnTheScreen();
    expect(screen.getByLabelText('Buscar aluno ou turma')).toBeOnTheScreen();
    expect(screen.getByRole('button', { name: 'Avisos' })).toBeOnTheScreen();
    expect(screen.getByRole('header', { name: 'Bom dia' })).toBeOnTheScreen();
    expect(screen.getByRole('button', { name: 'Fazer chamada' })).toBeOnTheScreen();
    expect(screen.queryByRole('button', { name: 'Voltar' })).not.toBeOnTheScreen();
  });

  it('na web larga, com overlap, reserva space-16 embaixo para os cartões', async () => {
    jest.mocked(useLayoutMode).mockReturnValue('wide');
    await renderWithTheme(<FrameHeader back={false} title="Início" overlap />);
    expect(
      StyleSheet.flatten(screen.getByTestId('frame-header-body').props.style).paddingBottom,
    ).toBe(theme.space[8] + theme.space[16]);
  });

  it('no celular: sem linhas de campo e sem busca', async () => {
    await renderWithTheme(<FrameHeader back={false} title="Turmas" />);
    expect(screen.queryByTestId('field-lines', hidden)).not.toBeOnTheScreen();
    expect(screen.queryByLabelText('Buscar aluno ou turma')).not.toBeOnTheScreen();
  });

  it('no celular, o início pede a busca e o sininho no alto', async () => {
    await renderWithTheme(<FrameHeader back={false} title="Início" search />);
    expect(screen.getByLabelText('Buscar aluno ou turma')).toBeOnTheScreen();
    expect(screen.getByRole('button', { name: 'Avisos' })).toBeOnTheScreen();
  });

  const titleFont = () =>
    StyleSheet.flatten(screen.getByRole('header', { name: 'Alunos' }).props.style);

  it('título em Inter 700: title-xl na web larga', async () => {
    jest.mocked(useLayoutMode).mockReturnValue('wide');
    await renderWithTheme(<FrameHeader back={false} title="Alunos" />);
    expect(titleFont()).toMatchObject(theme.typography.titleXl.style);
  });

  it('título em Inter 700: title no celular', async () => {
    await renderWithTheme(<FrameHeader back={false} title="Alunos" />);
    expect(titleFont()).toMatchObject(theme.typography.title.style);
  });

  it('no celular, o nome da turma da chamada fica em Barlow (displayTitle)', async () => {
    await renderWithTheme(<FrameHeader back={false} title="Sub-9 manhã" displayTitle />);
    expect(
      StyleSheet.flatten(screen.getByRole('header', { name: 'Sub-9 manhã' }).props.style),
    ).toMatchObject(theme.typography.displayLg.style);
  });

  it('o placar e a barra de presentes', async () => {
    await renderWithTheme(
      <FrameHeader
        back={false}
        title="Sub-9 manhã"
        score={{ value: 11, total: 12, accessibilityLabel: '11 de 12 presentes' }}
      />,
    );
    expect(screen.getByTestId('frame-header-score')).toHaveAccessibleName('11 de 12 presentes');
    expect(screen.getByTestId('frame-header-progress', hidden)).toBeOnTheScreen();
  });
});

describe('AuthFrame', () => {
  it('na web larga, a faixa traz a frase do produto; no celular, só o logo', async () => {
    jest.mocked(useLayoutMode).mockReturnValue('wide');
    await renderWithTheme(
      <AuthFrame>
        <Text>Entrar</Text>
      </AuthFrame>,
    );
    expect(screen.getByRole('header', { name: 'FUTFuture' })).toBeOnTheScreen();
    expect(screen.getByText(AUTH_TAGLINE)).toBeOnTheScreen();
  });

  it('no celular, sem a frase', async () => {
    await renderWithTheme(
      <AuthFrame>
        <Text>Entrar</Text>
      </AuthFrame>,
    );
    expect(screen.getByRole('header', { name: 'FUTFuture' })).toBeOnTheScreen();
    expect(screen.queryByText(AUTH_TAGLINE)).not.toBeOnTheScreen();
    expect(screen.getByText('Entrar')).toBeOnTheScreen();
  });
});
