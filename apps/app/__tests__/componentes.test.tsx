import { fireEvent, render, screen } from '@testing-library/react-native';
import ComponentCatalogRoute from '../src/app/dev/componentes';

describe('catálogo /dev/componentes', () => {
  it('mostra os componentes nos dois temas', async () => {
    await render(<ComponentCatalogRoute />);

    expect(screen.getByText('Tema claro')).toBeOnTheScreen();
    expect(screen.getByText('Tema escuro')).toBeOnTheScreen();
    // 5 chips na seção de status em cada tema
    expect(screen.getAllByLabelText('Status: Atrasado')).toHaveLength(2);
    expect(screen.getAllByText('Pagar com Pix')).toHaveLength(4);
    // Um FrameHeader (com voltar) em cada tema
    expect(screen.getAllByRole('button', { name: 'Voltar' })).toHaveLength(2);
    // Sobre o topo escuro: busca e sininho, nos dois temas
    expect(screen.getAllByRole('button', { name: 'Avisos' })).toHaveLength(2);
    // Chamada: os três selos e a linha do aluno, nos dois temas
    expect(screen.getAllByText('Justificada', { includeHiddenElements: true })).toHaveLength(2);
    expect(screen.getAllByLabelText('11 de 12 presentes')).toHaveLength(2);
    expect(
      screen.getAllByRole('button', { name: 'Arthur Lima Teste, 12 treinos seguidos, presente' }),
    ).toHaveLength(2);
    // Sequência: foguinho e texto, no singular também
    expect(screen.getAllByLabelText('1 treino seguido')).toHaveLength(2);
    expect(screen.getAllByRole('checkbox', { name: 'segunda-feira' })).toHaveLength(4);
    // Escolha de turma, filtro e confirmação, nos dois temas
    expect(screen.getAllByRole('radio', { name: /^Sub-9 manhã, / })).toHaveLength(4);
    expect(screen.getAllByRole('radio', { name: 'Sem turma' })).toHaveLength(2);
    expect(screen.getAllByRole('header', { name: 'Arquivar a turma?' })).toHaveLength(2);
  });

  it('troca o item ativo da barra de navegação', async () => {
    await render(<ComponentCatalogRoute />);

    const [alunos] = screen.getAllByRole('tab', { name: 'Alunos' });
    expect(alunos).not.toBeSelected();
    await fireEvent.press(alunos!);
    expect(screen.getAllByRole('tab', { name: 'Alunos' })[0]).toBeSelected();
  });
});
