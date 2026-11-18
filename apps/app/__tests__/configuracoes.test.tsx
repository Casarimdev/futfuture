import {
  SCHOOL_BRAND_MESSAGES,
  SCHOOL_COLOR_PRESETS,
  normalizeSchoolColor,
} from '@futfuture/shared';
import { act, fireEvent, screen } from 'expo-router/testing-library';
import type { SchoolSummary } from '../src/auth/AuthProvider';
import { buttonStyle } from '../src/components/Button';
import { GuardianPageView } from '../src/guardianPage/GuardianPageView';
import type { SchoolBrand, SchoolSettingsApi } from '../src/settings/api';
import type { PickLogoResult } from '../src/settings/pickLogo';
import { SchoolSettingsView } from '../src/settings/SchoolSettingsView';
import { createTheme, createSchoolTheme } from '../src/theme';
import { renderWithTheme } from '../test/renderWithTheme';
import { supabaseMock } from '../test/supabaseMock';

jest.mock('../src/lib/supabase');

const SCHOOL: SchoolSummary = {
  id: '99999999-9999-4999-8999-999999999999',
  name: 'Escolinha Bola de Ouro',
  timezone: 'America/Sao_Paulo',
  city: 'Taubaté',
  role: 'owner',
};

const YELLOW = SCHOOL_COLOR_PRESETS.find((preset) => preset.name === 'Amarelo')!.value;
const RED = SCHOOL_COLOR_PRESETS.find((preset) => preset.name === 'Vermelho')!.value;
const OLD_PATH = `${SCHOOL.id}/11111111-1111-4111-8111-111111111111.png`;

function fakeApi(start: Partial<SchoolBrand> = {}): jest.Mocked<SchoolSettingsApi> {
  let brand: SchoolBrand = { brandColor: null, logoPath: null, logoUrl: null, ...start };
  return {
    getSchoolBrand: jest.fn(async () => ({ data: brand, error: null })),
    saveSchoolColor: jest.fn(async (_id: string, color: string | null) => {
      brand = { ...brand, brandColor: color };
      return { data: null, error: null };
    }),
    uploadSchoolLogo: jest.fn(async () => {
      brand = {
        ...brand,
        logoPath: `${SCHOOL.id}/22222222-2222-4222-8222-222222222222.png`,
        logoUrl: 'https://projeto.supabase.test/sign/novo',
      };
      return { data: brand, error: null };
    }),
    removeSchoolLogo: jest.fn(async () => {
      brand = { ...brand, logoPath: null, logoUrl: null };
      return { data: null, error: null };
    }),
  } as unknown as jest.Mocked<SchoolSettingsApi>;
}

beforeEach(() => {
  supabaseMock.mockReset();
  supabaseMock.mockSetSession(supabaseMock.mockSession());
  supabaseMock.mockSetSchool({ id: SCHOOL.id, name: SCHOOL.name }, 'owner');
});

describe('regra da borda (cor clara)', () => {
  it('amarelo: o tema marca a borda e o botão principal ganha borda em border-strong', () => {
    const base = createTheme('light');
    const yellow = createSchoolTheme(base, YELLOW);
    expect(yellow.schoolOutline).toBe(true);
    expect(
      buttonStyle(yellow, { variant: 'primary', pressed: false, disabled: false, focused: false }),
    ).toMatchObject({ borderWidth: base.line.border, borderColor: base.colors.borderStrong });
    // O texto continua legível: ink sobre o amarelo.
    expect(yellow.colors.onSchool).toBe(base.colors.ink);
  });

  it('azul padrão e vermelho: sem borda', () => {
    const base = createTheme('light');
    for (const color of [null, RED]) {
      const theme = createSchoolTheme(base, color);
      expect(theme.schoolOutline).toBe(false);
      expect(
        buttonStyle(theme, { variant: 'primary', pressed: false, disabled: false, focused: false }),
      ).not.toHaveProperty('borderWidth');
    }
  });

  it('o tema do dono nunca liga a borda', () => {
    expect(createTheme('light').schoolOutline).toBe(false);
  });
});

describe('página do responsável: escudo, borda e rodapé', () => {
  const page = {
    school: {
      name: 'Escolinha Bola de Ouro',
      brandColor: YELLOW,
      timezone: 'America/Sao_Paulo',
      logoUrl: 'https://projeto.supabase.test/sign/escudo',
    },
    guardian: { firstName: 'Marta' },
    children: [],
    expiresAt: '2026-12-18T02:30:00Z',
    consent: {
      termsVersion: 'rascunho-2026-11-17',
      termsAccepted: true,
      whatsappVersion: 'rascunho-2026-11-17',
      whatsappAllowed: false,
    },
    invoices: { today: '2026-11-17', open: [], paid: [] },
    attendance: { month: '2026-11-01', today: '2026-11-17', children: [] },
    announcements: { items: [] },
  };

  it('mostra o escudo e, se ele não carregar, as iniciais', async () => {
    await renderWithTheme(
      <GuardianPageView state={{ status: 'ready', page }} onRetry={() => {}} />,
    );
    const logo = screen.getByTestId('school-logo', { includeHiddenElements: true });
    expect(logo.props.source).toEqual({ uri: 'https://projeto.supabase.test/sign/escudo' });
    await act(async () => logo.props.onError());
    expect(screen.getByTestId('school-initials')).toBeOnTheScreen();
  });

  it('sem escudo: as iniciais', async () => {
    await renderWithTheme(
      <GuardianPageView
        state={{ status: 'ready', page: { ...page, school: { ...page.school, logoUrl: null } } }}
        onRetry={() => {}}
      />,
    );
    expect(screen.getByTestId('school-initials')).toBeOnTheScreen();
  });

  it('cor clara: o topo ganha borda embaixo; e o rodapé "feito com FUTFuture"', async () => {
    await renderWithTheme(
      <GuardianPageView state={{ status: 'ready', page }} onRetry={() => {}} />,
    );
    const header = screen.getByTestId('school-header');
    const style = Object.assign({}, ...[header.props.style].flat(Infinity).filter(Boolean));
    expect(style.borderBottomWidth).toBe(1);
    expect(screen.getByText('feito com FUTFuture')).toBeOnTheScreen();
  });
});

describe('Configurações', () => {
  it('escolher uma cor pronta e salvar', async () => {
    const api = fakeApi();
    await renderWithTheme(<SettingsHarness api={api} />);
    await fireEvent.press(await screen.findByRole('radio', { name: 'Vermelho' }));
    await fireEvent.press(screen.getByRole('button', { name: 'Salvar cor' }));
    expect(api.saveSchoolColor).toHaveBeenCalledWith(SCHOOL.id, RED);
  });

  it('amarelo: a prévia avisa da borda', async () => {
    await renderWithTheme(<SettingsHarness api={fakeApi()} />);
    await fireEvent.press(await screen.findByRole('radio', { name: 'Amarelo' }));
    expect(screen.getByText(SCHOOL_BRAND_MESSAGES.colorOutline)).toBeOnTheScreen();
  });

  it('outra cor: código inválido mostra o erro e não salva; o válido salva normalizado', async () => {
    const api = fakeApi();
    await renderWithTheme(<SettingsHarness api={api} />);
    await fireEvent.press(await screen.findByRole('radio', { name: 'Outra cor' }));
    await fireEvent.changeText(screen.getByLabelText('Código da cor'), 'azul');
    await fireEvent.press(screen.getByRole('button', { name: 'Salvar cor' }));
    expect(screen.getByText(SCHOOL_BRAND_MESSAGES.colorInvalid)).toBeOnTheScreen();
    expect(api.saveSchoolColor).not.toHaveBeenCalled();
    await fireEvent.changeText(screen.getByLabelText('Código da cor'), 'fc0');
    await fireEvent.press(screen.getByRole('button', { name: 'Salvar cor' }));
    // "fc0" vira o código completo em maiúsculas, como o banco guarda.
    expect(api.saveSchoolColor).toHaveBeenCalledWith(SCHOOL.id, normalizeSchoolColor('FFCC00'));
  });

  it('o azul padrão grava null, e "Voltar ao azul padrão" também', async () => {
    const api = fakeApi({ brandColor: RED });
    await renderWithTheme(<SettingsHarness api={api} />);
    await fireEvent.press(await screen.findByRole('button', { name: 'Voltar ao azul padrão' }));
    expect(api.saveSchoolColor).toHaveBeenLastCalledWith(SCHOOL.id, null);
  });

  it('escudo recusado no seletor: a frase, sem enviar', async () => {
    const api = fakeApi();
    await renderWithTheme(
      <SettingsHarness
        api={api}
        pickLogo={async () => ({ status: 'error', message: SCHOOL_BRAND_MESSAGES.logoTooLarge })}
      />,
    );
    await fireEvent.press(await screen.findByRole('button', { name: 'Enviar escudo' }));
    expect(await screen.findByText(SCHOOL_BRAND_MESSAGES.logoTooLarge)).toBeOnTheScreen();
    expect(api.uploadSchoolLogo).not.toHaveBeenCalled();
  });

  it('trocar o escudo manda o arquivo e o caminho antigo; remover pede confirmação', async () => {
    const api = fakeApi({
      logoPath: OLD_PATH,
      logoUrl: 'https://projeto.supabase.test/sign/velho',
    });
    const bytes = new Uint8Array([1, 2, 3]);
    await renderWithTheme(
      <SettingsHarness
        api={api}
        pickLogo={async () => ({ status: 'picked', bytes, type: 'image/png' })}
      />,
    );
    await fireEvent.press(await screen.findByRole('button', { name: 'Trocar escudo' }));
    expect(api.uploadSchoolLogo).toHaveBeenCalledWith(
      SCHOOL.id,
      { bytes, type: 'image/png' },
      OLD_PATH,
    );
    expect((await screen.findByTestId('settings-logo')).props.source).toEqual({
      uri: 'https://projeto.supabase.test/sign/novo',
    });

    await fireEvent.press(screen.getByRole('button', { name: 'Remover escudo' }));
    expect(screen.getByRole('header', { name: 'Remover o escudo?' })).toBeOnTheScreen();
    expect(api.removeSchoolLogo).not.toHaveBeenCalled();
    const buttons = screen.getAllByRole('button', { name: 'Remover escudo' });
    await fireEvent.press(buttons[buttons.length - 1]!);
    expect(api.removeSchoolLogo).toHaveBeenCalledWith(
      SCHOOL.id,
      `${SCHOOL.id}/22222222-2222-4222-8222-222222222222.png`,
    );
    expect(await screen.findByRole('button', { name: 'Enviar escudo' })).toBeOnTheScreen();
  });
});

/** A view fora do roteador: o useFocusEffect vira um useEffect (mock abaixo). */
function SettingsHarness(props: {
  api: SchoolSettingsApi;
  pickLogo?: () => Promise<PickLogoResult>;
}) {
  return <SchoolSettingsView school={SCHOOL} {...props} />;
}

jest.mock('expo-router', () => {
  const actual = jest.requireActual('expo-router');
  const { useEffect } = jest.requireActual('react');
  return {
    ...actual,
    useFocusEffect: (effect: () => void) => useEffect(effect, [effect]),
  };
});
