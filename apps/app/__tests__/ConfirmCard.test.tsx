import { fireEvent, screen } from '@testing-library/react-native';
import { AccessibilityInfo } from 'react-native';
import { ConfirmCard } from '../src/components';
import { renderWithTheme } from '../test/renderWithTheme';

describe('ConfirmCard', () => {
  it('mostra título, texto e as ações como botões secundários, na ordem', async () => {
    const archive = jest.fn();
    const cancel = jest.fn();
    await renderWithTheme(
      <ConfirmCard
        title="Arquivar a turma?"
        message="Esta turma tem 2 alunos. Mova os alunos antes ou arquive mesmo assim?"
        actions={[
          { label: 'Arquivar mesmo assim', onPress: archive },
          { label: 'Cancelar', onPress: cancel },
        ]}
      />,
    );

    expect(screen.getByRole('header', { name: 'Arquivar a turma?' })).toBeOnTheScreen();
    expect(screen.getByText(/Esta turma tem 2 alunos/)).toBeOnTheScreen();
    expect(screen.getAllByRole('button').map((b) => b.props.accessibilityLabel)).toEqual([
      'Arquivar mesmo assim',
      'Cancelar',
    ]);
    await fireEvent.press(screen.getByRole('button', { name: 'Arquivar mesmo assim' }));
    expect(archive).toHaveBeenCalledTimes(1);
    expect(cancel).not.toHaveBeenCalled();
  });

  it('é anunciado ao aparecer e leva o foco do leitor de tela para o título', async () => {
    const focus = jest.spyOn(AccessibilityInfo, 'sendAccessibilityEvent');
    await renderWithTheme(
      <ConfirmCard
        title="Inativar?"
        message="Texto"
        actions={[{ label: 'Cancelar', onPress: jest.fn() }]}
      />,
    );
    expect(screen.getByTestId('confirm-card').props.accessibilityLiveRegion).toBe('polite');
    expect(focus).toHaveBeenCalledWith(expect.anything(), 'focus');
    focus.mockRestore();
  });
});
