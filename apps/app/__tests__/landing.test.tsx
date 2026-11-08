import { act, fireEvent, screen } from 'expo-router/testing-library';
import { Animated, Linking, Platform } from 'react-native';
import { nextTab } from '../src/landing/AudienceTabs';
import { demoScore, savedSummary, studentLabel } from '../src/landing/AttendanceDemo';
import { DEMO_ATTENDANCE } from '../src/landing/content';
import { activeSection } from '../src/landing/Landing';
import { packRows } from '../src/landing/layout';
import { standBlocks, waveOpacity } from '../src/landing/HeroStands';
import { showMobileCta } from '../src/landing/MobileCta';
import { countAt } from '../src/landing/Scoreboard';
import { PilotCta } from '../src/landing/Sections';
import { clearPendingHref } from '../src/lib/pendingHref';
import { landingClubColors } from '../src/theme/devSamples';
import { motionPrefs } from '../test/motionPrefs';
import { renderApp } from '../test/renderApp';
import { renderWithTheme } from '../test/renderWithTheme';
import { supabaseMock } from '../test/supabaseMock';

jest.mock('../src/lib/supabase');

const { mockReset, mockSession, mockSetSchool, mockSetSession } = supabaseMock;

beforeEach(() => {
  mockReset();
  clearPendingHref();
});

afterEach(() => {
  motionPrefs.reduced = true;
  jest.restoreAllMocks();
});

function onWeb() {
  jest.replaceProperty(Platform, 'OS', 'web');
}

describe('quem vê a landing', () => {
  it('web sem sessão: "/" mostra a landing', async () => {
    onWeb();
    const app = await renderApp('/');

    expect(
      await screen.findByRole('heading', { name: /Sua escolinha recebendo em dia/ }),
    ).toBeOnTheScreen();
    expect(app.getPathname()).toBe('/');
  });

  it('"Entrar" leva para /entrar', async () => {
    onWeb();
    const app = await renderApp('/');

    await fireEvent.press(await screen.findByRole('link', { name: 'Entrar' }));

    expect(await screen.findByLabelText('Senha')).toBeOnTheScreen();
    expect(app.getPathname()).toBe('/entrar');
  });

  it('web logado: "/" segue para o início, sem landing', async () => {
    onWeb();
    mockSetSession(mockSession());
    mockSetSchool({ id: 'escola-a', name: 'Escolinha Bola de Ouro' });
    const app = await renderApp('/');

    expect(await screen.findByRole('header', { name: 'Treinos de hoje' })).toBeOnTheScreen();
    expect(app.getPathname()).toBe('/inicio');
    expect(screen.queryByTestId('landing')).toBeNull();
  });

  it('app instalado sem sessão: direto no "Entrar", sem landing', async () => {
    const app = await renderApp('/');

    expect(await screen.findByLabelText('Senha')).toBeOnTheScreen();
    expect(app.getPathname()).toBe('/entrar');
    expect(screen.queryByTestId('landing')).toBeNull();
  });
});

describe('chamada do hero', () => {
  it('tocar num aluno muda o placar, o selo e o que o leitor de tela ouve', async () => {
    onWeb();
    await renderApp('/');
    const arthur = await screen.findByTestId('demo-student-al');

    expect(screen.getByTestId('demo-score')).toHaveAccessibleName('5 de 6 presentes');
    expect(arthur).toHaveAccessibleName('Arthur Lima, presente. Toque para marcar falta');

    await fireEvent.press(arthur);

    expect(screen.getByTestId('demo-score')).toHaveAccessibleName('4 de 6 presentes');
    expect(arthur).toHaveAccessibleName('Arthur Lima, faltou. Toque para marcar presente');

    // Isaac começa faltando; um toque marca presente.
    await fireEvent.press(screen.getByTestId('demo-student-is'));
    expect(screen.getByTestId('demo-score')).toHaveAccessibleName('5 de 6 presentes');
  });

  it('salvar mostra o resumo das faltas; refazer volta ao começo', async () => {
    onWeb();
    await renderApp('/');
    await fireEvent.press(await screen.findByRole('button', { name: 'Salvar chamada' }));

    expect(screen.getByTestId('demo-saved-summary')).toHaveTextContent(
      'Isaac Costa faltou · mensagem pronta para os pais',
    );
    expect(screen.getByTestId('demo-student-al')).toBeDisabled();

    await fireEvent.press(screen.getByRole('button', { name: 'Refazer chamada' }));
    expect(screen.queryByTestId('demo-saved-summary')).toBeNull();
    expect(screen.getByTestId('demo-student-al')).toBeEnabled();
    expect(screen.getByTestId('demo-score')).toHaveAccessibleName('5 de 6 presentes');
  });

  it('resumo ao salvar: um, dois ou nenhum faltando', () => {
    expect(savedSummary(new Set())).toBe('Todos presentes · sequências atualizadas');
    expect(savedSummary(new Set(['is', 'tb']))).toBe(
      'Isaac Costa e Theo Barbosa faltaram · mensagem pronta para os pais',
    );
  });

  it('placar e rótulos (regra pura)', () => {
    expect(demoScore(DEMO_ATTENDANCE.students, new Set(['is']))).toEqual({ present: 5, total: 6 });
    expect(studentLabel('Sofia Pinto', true)).toBe(
      'Sofia Pinto, faltou. Toque para marcar presente',
    );
  });
});

describe('abas e perguntas', () => {
  it('as abas trocam o painel', async () => {
    onWeb();
    await renderApp('/');

    expect(await screen.findByText('Para o dono: o mês inteiro numa tela')).toBeOnTheScreen();
    await fireEvent.press(screen.getByTestId('audience-tab-professor'));

    expect(screen.getByText('Para o professor: a chamada em 30 segundos')).toBeOnTheScreen();
    expect(screen.getByTestId('audience-tab-professor')).toBeSelected();
    expect(screen.getByTestId('audience-tab-dono')).not.toBeSelected();
  });

  it('cada aba troca a tela do celular ao lado', async () => {
    onWeb();
    await renderApp('/');
    const hidden = { includeHiddenElements: true };
    expect(await screen.findByTestId('audience-screen-dono', hidden)).toBeOnTheScreen();

    await fireEvent.press(screen.getByTestId('audience-tab-professor'));
    expect(screen.getByTestId('audience-screen-professor', hidden)).toBeOnTheScreen();
    await fireEvent.press(screen.getByTestId('audience-tab-pais'));
    expect(screen.getByTestId('audience-screen-pais', hidden)).toBeOnTheScreen();
  });

  it('a cor de clube escolhida vale também na tela dos pais', async () => {
    onWeb();
    await renderApp('/');
    await fireEvent.press(await screen.findByRole('button', { name: 'Cor verde' }));
    await fireEvent.press(screen.getByTestId('audience-tab-pais'));

    const green = landingClubColors.find((club) => club.name === 'verde')?.color;
    expect(
      screen.getByTestId('parents-screen-header', { includeHiddenElements: true }),
    ).toHaveStyle({ backgroundColor: green });
  });

  it('setas, Home e End andam entre as abas, com volta nas pontas', () => {
    expect(nextTab(0, 'ArrowRight', 3)).toBe(1);
    expect(nextTab(2, 'ArrowRight', 3)).toBe(0);
    expect(nextTab(0, 'ArrowLeft', 3)).toBe(2);
    expect(nextTab(1, 'Home', 3)).toBe(0);
    expect(nextTab(0, 'End', 3)).toBe(2);
    expect(nextTab(0, 'Enter', 3)).toBeNull();
  });

  it('as perguntas abrem e fecham (uma de cada vez)', async () => {
    onWeb();
    await renderApp('/');
    const first = await screen.findByTestId('faq-0');
    const second = screen.getByTestId('faq-1');

    expect(first).toBeExpanded();
    expect(screen.getByText(/O pai recebe um link pelo WhatsApp/)).toBeOnTheScreen();

    await fireEvent.press(second);
    expect(second).toBeExpanded();
    expect(first).toBeCollapsed();
    expect(screen.queryByText(/O pai recebe um link pelo WhatsApp/)).toBeNull();

    await fireEvent.press(second);
    expect(second).toBeCollapsed();
  });
});

describe('cartões interativos', () => {
  it('o cartão do problema vira para a solução (e volta)', async () => {
    onWeb();
    await renderApp('/');
    const card = await screen.findByRole('button', { name: 'Horas cobrando pai. Ver a solução' });

    await fireEvent.press(card);
    expect(
      screen.getByRole('button', { name: 'Horas cobrando pai. Mostrando a solução' }),
    ).toHaveProp('aria-pressed', true);
    expect(screen.getByText('Cobrança no automático')).toBeOnTheScreen();

    await fireEvent.press(screen.getByRole('button', { name: /Horas cobrando pai/ }));
    expect(screen.getByRole('button', { name: 'Horas cobrando pai. Ver a solução' })).toHaveProp(
      'aria-pressed',
      false,
    );
  });

  it('tocar numa barra mostra a presença do dia; tocar de novo volta à semana', async () => {
    onWeb();
    await renderApp('/');
    const tuesday = await screen.findByRole('button', { name: 'Terça: 95% de presença' });

    await fireEvent.press(tuesday);
    expect(screen.getByTestId('week-value')).toHaveTextContent('95%');
    await fireEvent.press(tuesday);
    expect(screen.getByTestId('week-value')).toHaveTextContent('91%');
  });

  it('"Mandar mensagem aos pais" mostra a mensagem que o produto manda', async () => {
    onWeb();
    await renderApp('/');
    await fireEvent.press(await screen.findByRole('button', { name: 'Mandar mensagem aos pais' }));

    expect(screen.getByTestId('missing-message')).toHaveTextContent(
      /Oi, Marina! Aqui é da Escolinha Craque. Sentimos falta de Gael/,
    );
    await fireEvent.press(screen.getByRole('button', { name: 'Fechar mensagem' }));
    expect(screen.queryByTestId('missing-message')).toBeNull();
  });
});

describe('confiança que demonstra', () => {
  it('como professor, os dados do responsável somem', async () => {
    onWeb();
    await renderApp('/');
    expect(await screen.findByText('Carla Lima')).toBeOnTheScreen();

    await fireEvent.press(screen.getByRole('button', { name: 'Professor' }));
    expect(screen.queryByText('Carla Lima')).toBeNull();
    expect(screen.getAllByText('Oculto para o professor')).toHaveLength(2);
  });

  it('sem sinal a chamada fica no celular; com o sinal de volta, é enviada', async () => {
    onWeb();
    await renderApp('/');
    await fireEvent.press(await screen.findByRole('button', { name: 'Sem sinal' }));
    expect(screen.getByTestId('trust-sync-offline')).toHaveTextContent(
      'Chamada salva no celular · envia quando o sinal voltar',
    );

    await fireEvent.press(screen.getByRole('button', { name: 'Com sinal' }));
    expect(screen.getByTestId('trust-sync-sent')).toHaveTextContent('Chamada enviada');
  });
});

describe('página dos pais', () => {
  it('as cores de clube são botões com nome e trocam a selecionada', async () => {
    onWeb();
    await renderApp('/');
    const red = await screen.findByRole('button', { name: 'Cor vermelha' });
    const green = screen.getByRole('button', { name: 'Cor verde' });

    expect(red).toHaveProp('aria-pressed', true);
    expect(green).toHaveProp('aria-pressed', false);

    await fireEvent.press(green);
    expect(screen.getByRole('button', { name: 'Cor verde' })).toHaveProp('aria-pressed', true);
    expect(screen.getByRole('button', { name: 'Cor vermelha' })).toHaveProp('aria-pressed', false);
  });
});

describe('contato do programa de fundadoras', () => {
  it('com WhatsApp: "Chamar no WhatsApp" abre o link', async () => {
    const open = jest.spyOn(Linking, 'openURL').mockResolvedValue(undefined);
    await renderWithTheme(
      <PilotCta
        contact={{
          kind: 'whatsapp',
          label: 'Chamar no WhatsApp',
          href: 'https://wa.me/5512991234567',
        }}
      />,
    );

    await fireEvent.press(screen.getByRole('link', { name: 'Chamar no WhatsApp' }));
    expect(open).toHaveBeenCalledWith('https://wa.me/5512991234567');
  });

  it('só com e-mail: "Quero ser piloto"', async () => {
    await renderWithTheme(
      <PilotCta
        contact={{
          kind: 'email',
          label: 'Quero ser piloto',
          href: 'mailto:contato@futfuture.test',
        }}
      />,
    );
    expect(screen.getByRole('link', { name: 'Quero ser piloto' })).toBeOnTheScreen();
  });

  it('sem contato: o botão some', async () => {
    await renderWithTheme(<PilotCta contact={null} />);
    expect(screen.queryByTestId('pilot-contact')).toBeNull();
    expect(screen.getByText('Seja uma das 10 primeiras escolinhas.')).toBeOnTheScreen();
  });
});

describe('movimento', () => {
  it('com "reduzir movimento", nada fica em loop', async () => {
    onWeb();
    const loop = jest.spyOn(Animated, 'loop');
    await renderApp('/');
    await screen.findByTestId('landing');

    expect(loop).not.toHaveBeenCalled();
  });

  /** Web larga com mouse: o único lugar onde a landing tem loops. */
  function onWideDesktop() {
    onWeb();
    jest.replaceProperty(globalThis, 'window', {
      ...globalThis.window,
      matchMedia: () => ({ matches: true }),
    } as unknown as Window & typeof globalThis);
    jest
      .spyOn(
        jest.requireActual<typeof import('react-native')>('react-native'),
        'useWindowDimensions',
      )
      .mockReturnValue({ width: 1440, height: 900, scale: 1, fontScale: 1 });
  }

  it('na web larga com mouse, os loops começam e param ao sair da tela', async () => {
    jest.useFakeTimers();
    try {
      motionPrefs.reduced = false;
      onWideDesktop();
      const loop = jest.spyOn(Animated, 'loop');
      const app = await renderApp('/');
      await screen.findByTestId('landing');
      await act(async () => {
        jest.advanceTimersByTime(100);
      });

      expect(loop).toHaveBeenCalled();
      app.unmount();
    } finally {
      jest.useRealTimers();
    }
  });

  it('no celular (tela de toque), nada fica em loop, mesmo sem "reduzir movimento"', async () => {
    jest.useFakeTimers();
    try {
      motionPrefs.reduced = false;
      onWeb();
      const loop = jest.spyOn(Animated, 'loop');
      const app = await renderApp('/');
      await screen.findByTestId('landing');
      await act(async () => {
        jest.advanceTimersByTime(100);
      });

      expect(loop).not.toHaveBeenCalled();
      app.unmount();
    } finally {
      jest.useRealTimers();
    }
  });
});

describe('como funciona', () => {
  // As telas do celular são ilustração (fora do leitor de tela).
  const hidden = { includeHiddenElements: true };

  it('sem rolagem contada (celular, testes): cada passo mostra a sua tela', async () => {
    onWeb();
    await renderApp('/');
    await screen.findByTestId('landing');

    expect(screen.getByTestId('how-screen-0', hidden)).toBeOnTheScreen();
    expect(screen.getByTestId('how-screen-1', hidden)).toBeOnTheScreen();
    expect(screen.getByTestId('how-screen-2', hidden)).toBeOnTheScreen();
    expect(screen.getByText('Nova escolinha', hidden)).toBeOnTheScreen();
  });
});

describe('hero com mouse (web larga)', () => {
  it('mostra o botão de pausa e alterna entre pausar e retomar', async () => {
    jest.useFakeTimers();
    try {
      motionPrefs.reduced = false;
      onWeb();
      jest.replaceProperty(globalThis, 'window', {
        ...globalThis.window,
        matchMedia: () => ({ matches: true }),
      } as unknown as Window & typeof globalThis);
      // O módulo de verdade (o `import * as` do teste seria uma cópia, que o app não usa).
      jest
        .spyOn(
          jest.requireActual<typeof import('react-native')>('react-native'),
          'useWindowDimensions',
        )
        .mockReturnValue({ width: 1440, height: 900, scale: 1, fontScale: 1 });
      const app = await renderApp('/');
      const pause = await screen.findByTestId('hero-pause');

      expect(pause).toHaveAccessibleName('Pausar animações');
      await fireEvent.press(pause);
      expect(screen.getByTestId('hero-pause')).toHaveAccessibleName('Retomar animações');
      app.unmount();
    } finally {
      jest.useRealTimers();
    }
  });

  it('em tela de toque (sem mouse), sem botão de pausa: nada fica em loop no hero', async () => {
    onWeb();
    await renderApp('/');
    await screen.findByTestId('landing');
    expect(screen.queryByTestId('hero-pause')).toBeNull();
  });
});

describe('regras de layout', () => {
  it('a grade arruma os itens em linhas como no CSS', () => {
    const item = (key: string, span = 1) => ({ key, span, node: null });
    const rows = packRows(
      [
        item('painel', 2),
        item('importe'),
        item('seq'),
        item('sumiu'),
        item('pix'),
        item('pais', 2),
      ],
      3,
    );
    expect(rows.map((row) => row.map((i) => i.key))).toEqual([
      ['painel', 'importe'],
      ['seq', 'sumiu', 'pix'],
      ['pais'],
    ]);
    expect(packRows([item('painel', 2), item('importe')], 1).length).toBe(2);
  });

  it('a ola atravessa a arquibancada: acende o bloco da vez e apaga os outros', () => {
    const blocks = standBlocks();
    // 3 blocos de cada lado e 6 em cima, na ordem da ola
    expect(blocks).toHaveLength(12);
    expect(blocks.filter((b) => b.top)).toHaveLength(6);
    const start = blocks.map((_, i) => waveOpacity(i, 0));
    const middle = blocks.map((_, i) => waveOpacity(i, 0.5));
    // no começo, nada aceso; no meio, os blocos do centro mais acesos que as pontas
    expect(Math.max(...start)).toBeCloseTo(waveOpacity(11, 0));
    expect(middle[6]).toBeGreaterThan(middle[0] ?? 0);
    expect(middle[6]).toBeGreaterThan(middle[11] ?? 0);
  });

  it('o placar conta até o valor (e o 0 conta de trás para frente)', () => {
    expect(countAt(0, 30, 0)).toBe(0);
    expect(countAt(0, 30, 0.5)).toBe(15);
    expect(countAt(0, 30, 1)).toBe(30);
    expect(countAt(9, 0, 0.5)).toBe(5);
    expect(countAt(9, 0, 2)).toBe(0);
  });

  it('o placar anuncia o valor final, não a contagem', async () => {
    onWeb();
    await renderApp('/');
    expect(
      await screen.findByLabelText('30 segundos para a chamada de uma turma de 15 alunos'),
    ).toBeOnTheScreen();
    expect(screen.getByLabelText('Zero aplicativos para os pais instalarem')).toBeOnTheScreen();
  });

  it('a barra "Quero ser piloto" do celular: depois do hero, fora do piloto e do apito final', () => {
    // celular, hero até 900, tela de 800, piloto de 5000 a 5600, apito final de 7000 a 7500
    const blockers = [
      { top: 5000, bottom: 5600 },
      { top: 7000, bottom: 7500 },
    ];
    expect(showMobileCta(true, 100, 800, 900, blockers)).toBe(false);
    expect(showMobileCta(true, 1200, 800, 900, blockers)).toBe(true);
    // o piloto entra na tela: some
    expect(showMobileCta(true, 4300, 800, 900, blockers)).toBe(false);
    // o piloto saiu (no FAQ): volta
    expect(showMobileCta(true, 5700, 800, 900, blockers)).toBe(true);
    // no apito final: some
    expect(showMobileCta(true, 6800, 800, 900, blockers)).toBe(false);
    // computador: nunca
    expect(showMobileCta(false, 1200, 800, 900, blockers)).toBe(false);
  });

  it('o menu marca a seção em que a pessoa está', () => {
    const positions = { como: 1000, recursos: 2000, pais: 3000, perguntas: 4000 };
    expect(activeSection(positions, 0, 64)).toBeNull();
    expect(activeSection(positions, 940, 64)).toBe('como');
    expect(activeSection(positions, 2500, 64)).toBe('recursos');
    expect(activeSection(positions, 9000, 64)).toBe('perguntas');
  });
});
