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
    // Barra superior e dias da semana, nos dois temas
    expect(screen.getAllByRole('button', { name: 'Voltar' })).toHaveLength(4);
    expect(screen.getAllByRole('checkbox', { name: 'segunda-feira' })).toHaveLength(4);
  });

  it('troca o item ativo da barra de navegação', async () => {
    await render(<ComponentCatalogRoute />);

    const [alunos] = screen.getAllByRole('tab', { name: 'Alunos' });
    expect(alunos).not.toBeSelected();
    await fireEvent.press(alunos!);
    expect(screen.getAllByRole('tab', { name: 'Alunos' })[0]).toBeSelected();
  });
});
