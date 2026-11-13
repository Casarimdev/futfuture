import { NETWORK_ERROR_MESSAGE, PHONE_INVALID_MESSAGE } from '@futfuture/shared';
import { fireEvent, screen, waitFor } from 'expo-router/testing-library';
import { renderApp } from '../test/renderApp';
import { supabaseMock } from '../test/supabaseMock';

jest.mock('../src/lib/supabase');

const { supabase, mockFailSchoolCheck, mockReset, mockSession, mockSetSchool, mockSetSession } =
  supabaseMock;

const created = {
  id: 'escola-nova',
  name: 'Escolinha Bola de Ouro',
  phone: '+5512991234567',
  city: 'Taubaté',
  state: 'SP',
};

beforeEach(() => {
  mockReset();
  mockSetSession(mockSession());
});

async function openOnboarding() {
  const app = await renderApp('/');
  await screen.findByText('Vamos criar sua escola');
  return app;
}

async function fill(label: string, value: string) {
  await fireEvent.changeText(screen.getByLabelText(label), value);
}

async function fillForm() {
  await fill('Seu nome completo', '  Carla   Mendes ');
  await fill('Nome da escola', ' Escolinha Bola de Ouro ');
  await fill('Telefone ou WhatsApp', '(12) 99123-4567');
  await fill('Cidade (opcional)', 'Taubaté');
  await fill('Estado (opcional)', 'sp');
}

async function submit() {
  await fireEvent.press(screen.getByRole('button', { name: 'Criar escola' }));
}

describe('Criar a escola', () => {
  it('mostra o que falta sem chamar o servidor', async () => {
    await openOnboarding();
    await fill('Telefone ou WhatsApp', '9123');

    await submit();

    expect(screen.getByText('Digite o nome completo.')).toBeOnTheScreen();
    expect(screen.getByText('Digite o nome da escola.')).toBeOnTheScreen();
    expect(screen.getByText(PHONE_INVALID_MESSAGE)).toBeOnTheScreen();
    expect(supabase.rpc).not.toHaveBeenCalled();
  });

  it('formata o telefone enquanto digita e o estado em maiúsculas', async () => {
    await openOnboarding();

    await fill('Telefone ou WhatsApp', '+55 12 99123-4567');
    expect(screen.getByLabelText('Telefone ou WhatsApp')).toHaveDisplayValue('(12) 99123-4567');
    await fill('Telefone ou WhatsApp', '(12) 99123-45678');
    expect(screen.getByLabelText('Telefone ou WhatsApp')).toHaveDisplayValue('(12) 99123-4567');
    await fill('Telefone ou WhatsApp', '1231234567');
    expect(screen.getByLabelText('Telefone ou WhatsApp')).toHaveDisplayValue('(12) 3123-4567');

    await fill('Estado (opcional)', 'spx');
    expect(screen.getByLabelText('Estado (opcional)')).toHaveDisplayValue('SP');
  });

  it('cria a escola com o telefone em E.164 e abre o início', async () => {
    supabase.rpc.mockResolvedValueOnce({ data: created, error: null, status: 200 });
    const app = await openOnboarding();
    await fillForm();

    await submit();

    expect(supabase.rpc).toHaveBeenCalledWith('create_school', {
      p_name: 'Escolinha Bola de Ouro',
      p_phone: '+5512991234567',
      p_full_name: 'Carla Mendes',
      p_city: 'Taubaté',
      p_state: 'SP',
    });
    // O início abre com os dados da escola (os treinos de hoje só aparecem com ela carregada).
    expect(await screen.findByRole('header', { name: 'Treinos de hoje' })).toBeOnTheScreen();
    expect(app.getPathname()).toBe('/inicio');
  });

  it('cidade e estado em branco vão como null', async () => {
    supabase.rpc.mockResolvedValueOnce({ data: created, error: null, status: 200 });
    await openOnboarding();
    await fill('Seu nome completo', 'Carla Mendes');
    await fill('Nome da escola', 'Escolinha Bola de Ouro');
    await fill('Telefone ou WhatsApp', '12991234567');

    await submit();

    expect(supabase.rpc).toHaveBeenCalledWith(
      'create_school',
      expect.objectContaining({ p_city: null, p_state: null }),
    );
  });

  it('se a escola já existe (outro aparelho), vai para o início sem criar outra', async () => {
    const app = await openOnboarding();
    await fillForm();
    mockSetSchool({ id: 'escola-a', name: 'Escola que já existia' });

    await submit();

    // O início abriu com a escola que já existia (é ela que ele lê).
    await waitFor(() =>
      expect(supabase.rpc).toHaveBeenCalledWith(
        'attendance_history',
        expect.objectContaining({ p_school_id: 'escola-a' }),
      ),
    );
    // O início lê os sumidos (attendance_history); o que não pode é criar outra escola.
    expect(supabase.rpc).not.toHaveBeenCalledWith('create_school', expect.anything());
    expect(app.getPathname()).toBe('/inicio');
  });

  it('sem internet na conferência, não cria e avisa', async () => {
    const app = await openOnboarding();
    await fillForm();
    mockFailSchoolCheck();

    await submit();

    expect(await screen.findByText(NETWORK_ERROR_MESSAGE)).toBeOnTheScreen();
    expect(supabase.rpc).not.toHaveBeenCalled();
    expect(app.getPathname()).toBe('/onboarding');
  });

  it('se o banco diz que o dono já tem escola, vai para ela', async () => {
    supabase.rpc.mockImplementationOnce(async () => {
      // A tentativa anterior criou a escola, mas a resposta se perdeu.
      mockSetSchool({ id: 'escola-a', name: 'Escola da tentativa anterior' });
      return {
        data: null,
        error: {
          message: 'Você já tem uma escola cadastrada.',
          details: '',
          hint: 'already_owner',
          code: 'P0001',
        },
        status: 400,
      };
    });
    const app = await openOnboarding();
    await fillForm();

    await submit();

    // O início abriu com a escola que já existia (é ela que ele lê).
    await waitFor(() =>
      expect(supabase.rpc).toHaveBeenCalledWith(
        'attendance_history',
        expect.objectContaining({ p_school_id: 'escola-a' }),
      ),
    );
    expect(app.getPathname()).toBe('/inicio');
  });

  it('sem internet ao criar, avisa e continua no formulário', async () => {
    supabase.rpc.mockResolvedValueOnce({
      data: null,
      error: supabaseMock.networkError,
      status: 0,
    });
    await openOnboarding();
    await fillForm();

    await submit();

    expect(await screen.findByText(NETWORK_ERROR_MESSAGE)).toBeOnTheScreen();
    expect(screen.getByLabelText('Nome da escola')).toBeOnTheScreen();
  });

  it('o nome do dono precisa de nome e sobrenome, sem chamar o servidor', async () => {
    await openOnboarding();
    await fillForm();
    await fill('Seu nome completo', ' Carla ');

    await submit();

    expect(screen.getByText('Digite nome e sobrenome.')).toBeOnTheScreen();
    expect(supabase.rpc).not.toHaveBeenCalled();
  });

  it('se o banco recusa o nome, o erro aparece no campo do nome', async () => {
    supabase.rpc.mockResolvedValueOnce({
      data: null,
      error: { message: '', details: '', hint: 'member_full_name_too_long', code: '22023' },
      status: 400,
    });
    await openOnboarding();
    await fillForm();

    await submit();

    expect(await screen.findByText('O nome pode ter até 120 letras.')).toBeOnTheScreen();
    expect(screen.getByLabelText('Seu nome completo')).toBeOnTheScreen();
  });
});
