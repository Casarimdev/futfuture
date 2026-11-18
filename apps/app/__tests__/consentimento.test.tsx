import {
  GUARDIAN_CONSENT_MESSAGES,
  GUARDIAN_PRIVACY_POLICY,
  GUARDIAN_TERMS_OF_USE,
  GUARDIAN_TERMS_VERSION,
  GUARDIAN_WHATSAPP_CONSENT_VERSION,
  type GuardianPage,
} from '@futfuture/shared';
import { act, fireEvent, screen, within } from '@testing-library/react-native';
import { CheckboxRow } from '../src/components';
import type { GuardianConsentOutcome } from '../src/guardianPage/api';
import { GuardianPageView } from '../src/guardianPage/GuardianPageView';
import { GuardianPageCard } from '../src/students/GuardianPageCard';
import type { GuardianLinkApi } from '../src/students/guardianLinkApi';
import { WithoutConsentGroup } from '../src/students/WithoutConsentGroup';
import { renderWithTheme } from '../test/renderWithTheme';

jest.mock('../src/lib/supabase');

const SCHOOL = { name: 'Escolinha Bola de Ouro', timezone: 'America/Sao_Paulo' };

function page(accepted: boolean, whatsappAllowed = false): GuardianPage {
  return {
    school: { name: SCHOOL.name, brandColor: null, timezone: SCHOOL.timezone, logoUrl: null },
    guardian: { firstName: 'Marta' },
    children: accepted ? [{ id: '11111111-1111-4111-8111-111111111111', firstName: 'Ana' }] : [],
    expiresAt: '2026-12-18T02:30:00Z',
    consent: {
      termsVersion: GUARDIAN_TERMS_VERSION,
      termsAccepted: accepted,
      whatsappVersion: GUARDIAN_WHATSAPP_CONSENT_VERSION,
      whatsappAllowed,
    },
    invoices: accepted ? { today: '2026-11-17', open: [], paid: [] } : null,
    attendance: accepted ? { month: '2026-11-01', today: '2026-11-17', children: [] } : null,
    announcements: accepted ? { items: [] } : null,
  };
}

const OK = (whatsappAllowed: boolean): GuardianConsentOutcome => ({
  status: 'ok',
  result: { termsAccepted: true, whatsappAllowed },
});

describe('CheckboxRow', () => {
  it('caixa de marcar com rótulo, estado para o leitor de tela e o erro', async () => {
    const onChange = jest.fn();
    await renderWithTheme(
      <CheckboxRow label="Li e aceito" checked={false} onChange={onChange} error="Marque." />,
    );
    const box = screen.getByRole('checkbox', { name: 'Li e aceito' });
    expect(box.props.accessibilityState).toEqual({ checked: false });
    expect(screen.getByText('Marque.')).toBeOnTheScreen();
    await fireEvent.press(box);
    expect(onChange).toHaveBeenCalledWith(true);
  });
});

describe('página antes do aceite', () => {
  it('só o aceite: sem mensalidades, presença nem comunicados, com o selo de texto provisório', async () => {
    await renderWithTheme(
      <GuardianPageView state={{ status: 'ready', page: page(false) }} onRetry={() => {}} />,
    );
    expect(screen.getByRole('header', { name: GUARDIAN_CONSENT_MESSAGES.title })).toBeOnTheScreen();
    expect(screen.getByText(GUARDIAN_CONSENT_MESSAGES.draft)).toBeOnTheScreen();
    expect(screen.queryByRole('header', { name: 'Mensalidades em aberto' })).toBeNull();
    expect(screen.queryByRole('header', { name: 'Comunicados' })).toBeNull();
    expect(screen.getByText('feito com FUTFuture')).toBeOnTheScreen();
  });

  it('os textos abrem na própria página, com o nome da escola', async () => {
    await renderWithTheme(
      <GuardianPageView state={{ status: 'ready', page: page(false) }} onRetry={() => {}} />,
    );
    await fireEvent.press(screen.getByRole('button', { name: 'Ler termos de uso' }));
    expect(screen.getByRole('header', { name: GUARDIAN_TERMS_OF_USE.title })).toBeOnTheScreen();
    expect(screen.getByText(/Esta página é da Escolinha Bola de Ouro/)).toBeOnTheScreen();
    await fireEvent.press(screen.getByRole('button', { name: 'Ler política de privacidade' }));
    expect(screen.getByRole('header', { name: GUARDIAN_PRIVACY_POLICY.title })).toBeOnTheScreen();
  });

  it('"Continuar" sem marcar os termos: a frase, sem enviar', async () => {
    const send = jest.fn(async () => OK(false));
    await renderWithTheme(
      <GuardianPageView
        state={{ status: 'ready', page: page(false) }}
        onRetry={() => {}}
        onSendConsent={send}
      />,
    );
    await fireEvent.press(screen.getByRole('button', { name: 'Aceitar e continuar' }));
    expect(screen.getByText(GUARDIAN_CONSENT_MESSAGES.acceptRequired)).toBeOnTheScreen();
    expect(send).not.toHaveBeenCalled();
  });

  it('aceitar sem o WhatsApp manda só a versão dos termos e busca a página de novo', async () => {
    const send = jest.fn(async () => OK(false));
    const onRetry = jest.fn();
    await renderWithTheme(
      <GuardianPageView
        state={{ status: 'ready', page: page(false) }}
        onRetry={onRetry}
        onSendConsent={send}
      />,
    );
    const whatsapp = screen.getByRole('checkbox', { name: /pelo WhatsApp/ });
    expect(whatsapp.props.accessibilityState).toEqual({ checked: false });
    await fireEvent.press(
      screen.getByRole('checkbox', { name: GUARDIAN_CONSENT_MESSAGES.acceptLabel }),
    );
    await fireEvent.press(screen.getByRole('button', { name: 'Aceitar e continuar' }));
    expect(send).toHaveBeenCalledWith({ termsVersion: GUARDIAN_TERMS_VERSION });
    expect(onRetry).toHaveBeenCalledTimes(1);
  });

  it('aceitar com o WhatsApp marcado manda os dois', async () => {
    const send = jest.fn(async () => OK(true));
    await renderWithTheme(
      <GuardianPageView
        state={{ status: 'ready', page: page(false) }}
        onRetry={() => {}}
        onSendConsent={send}
      />,
    );
    await fireEvent.press(
      screen.getByRole('checkbox', { name: GUARDIAN_CONSENT_MESSAGES.acceptLabel }),
    );
    await fireEvent.press(
      screen.getByRole('checkbox', {
        name: 'Quero receber mensagens da Escolinha Bola de Ouro pelo WhatsApp: lembretes de mensalidade e comunicados. Posso parar quando quiser.',
      }),
    );
    await fireEvent.press(screen.getByRole('button', { name: 'Aceitar e continuar' }));
    expect(send).toHaveBeenCalledWith({ termsVersion: GUARDIAN_TERMS_VERSION, whatsapp: true });
  });

  it('termos mudaram: a frase e "Atualizar a página"', async () => {
    const onRetry = jest.fn();
    await renderWithTheme(
      <GuardianPageView
        state={{ status: 'ready', page: page(false) }}
        onRetry={onRetry}
        onSendConsent={async () => ({ status: 'outdated' })}
      />,
    );
    await fireEvent.press(
      screen.getByRole('checkbox', { name: GUARDIAN_CONSENT_MESSAGES.acceptLabel }),
    );
    await fireEvent.press(screen.getByRole('button', { name: 'Aceitar e continuar' }));
    expect(await screen.findByText(GUARDIAN_CONSENT_MESSAGES.termsOutdated)).toBeOnTheScreen();
    await fireEvent.press(screen.getByRole('button', { name: 'Atualizar a página' }));
    expect(onRetry).toHaveBeenCalledTimes(1);
  });
});

describe('página depois do aceite: mensagens pelo WhatsApp', () => {
  it('não recebe: "Receber pelo WhatsApp" autoriza', async () => {
    const send = jest.fn(async () => OK(true));
    await renderWithTheme(
      <GuardianPageView
        state={{ status: 'ready', page: page(true, false) }}
        onRetry={() => {}}
        onSendConsent={send}
      />,
    );
    const card = screen.getByTestId('whatsapp-card');
    expect(within(card).getByText(GUARDIAN_CONSENT_MESSAGES.whatsappOff)).toBeOnTheScreen();
    await fireEvent.press(within(card).getByRole('button', { name: 'Receber pelo WhatsApp' }));
    expect(send).toHaveBeenCalledWith({ whatsapp: true });
    expect(
      await within(card).findByText(GUARDIAN_CONSENT_MESSAGES.whatsappAllowed),
    ).toBeOnTheScreen();
  });

  it('recebe: "Parar de receber" pede confirmação antes', async () => {
    const send = jest.fn(async () => OK(false));
    await renderWithTheme(
      <GuardianPageView
        state={{ status: 'ready', page: page(true, true) }}
        onRetry={() => {}}
        onSendConsent={send}
      />,
    );
    const card = screen.getByTestId('whatsapp-card');
    await fireEvent.press(within(card).getByRole('button', { name: 'Parar de receber' }));
    expect(
      within(card).getByRole('header', {
        name: GUARDIAN_CONSENT_MESSAGES.whatsappStopConfirmTitle,
      }),
    ).toBeOnTheScreen();
    expect(send).not.toHaveBeenCalled();
    await fireEvent.press(within(card).getAllByRole('button', { name: 'Parar de receber' })[0]!);
    expect(send).toHaveBeenCalledWith({ whatsapp: false });
  });
});

describe('ainda não autorizaram o WhatsApp (grupo do dono)', () => {
  const items = [
    {
      guardianId: 'g1',
      name: 'Marta Souza',
      phone: '+5512990000001',
      childrenNames: ['Ana Souza'],
    },
    { guardianId: 'g2', name: 'Paulo Lima', phone: '+5512990000002', childrenNames: [] },
  ];

  function api(): jest.Mocked<Pick<GuardianLinkApi, 'issueGuardianLink' | 'openUrl'>> {
    return {
      issueGuardianLink: jest.fn(async (id: string) => ({
        data: {
          url: `http://localhost:8081/responsavel#link-${id}`,
          expiresAt: '2026-12-18T02:30:00Z',
        },
        error: null,
      })),
      openUrl: jest.fn(async () => undefined),
    } as unknown as jest.Mocked<Pick<GuardianLinkApi, 'issueGuardianLink' | 'openUrl'>>;
  }

  it('contagem, envio guiado do link (um por vez) e o "Mandar pelo WhatsApp" de cada um', async () => {
    const fake = api();
    const onSendMessage = jest.fn();
    await renderWithTheme(
      <WithoutConsentGroup
        items={items}
        school={SCHOOL}
        api={fake}
        onSendMessage={onSendMessage}
      />,
    );
    expect(screen.getByText('2 responsáveis ainda não autorizaram o WhatsApp.')).toBeOnTheScreen();
    await fireEvent.press(
      screen.getByRole('button', { name: 'Mandar o link da página para os 2' }),
    );
    expect(fake.issueGuardianLink).toHaveBeenCalledWith('g1');
    const first = decodeURIComponent(String(fake.openUrl.mock.calls[0]![0]).split('?text=')[1]!);
    expect(first).toContain('comunicados de Ana: http://localhost:8081/responsavel#link-g1');
    expect(await screen.findByText('Próximo: Paulo (2 de 2)')).toBeOnTheScreen();
    await fireEvent.press(
      screen.getByRole('button', { name: 'Mandar o link da página para Paulo Lima' }),
    );
    const second = decodeURIComponent(String(fake.openUrl.mock.calls[1]![0]).split('?text=')[1]!);
    expect(second).toContain('comunicados da escola: http://localhost:8081/responsavel#link-g2');
    expect(await screen.findByText('Os 2 links foram abertos no WhatsApp.')).toBeOnTheScreen();

    await fireEvent.press(
      screen.getByRole('button', { name: 'Mandar pelo WhatsApp para Marta Souza' }),
    );
    expect(onSendMessage).toHaveBeenCalledWith(items[0]);
  });

  it('erro ao criar o link: a frase, sem abrir o WhatsApp', async () => {
    const fake = api();
    fake.issueGuardianLink.mockResolvedValueOnce({ data: null, error: 'Sem conexão.' });
    await renderWithTheme(
      <WithoutConsentGroup items={items} school={SCHOOL} api={fake} onSendMessage={() => {}} />,
    );
    await fireEvent.press(
      screen.getByRole('button', { name: 'Mandar o link da página para os 2' }),
    );
    expect(await screen.findByText('Sem conexão.')).toBeOnTheScreen();
    expect(fake.openUrl).not.toHaveBeenCalled();
  });
});

describe('ficha do aluno: o que o responsável decidiu', () => {
  const guardian = { id: 'resp-1', name: 'Marta Souza', phone: '+5512999990000' };

  function cardApi(status: Awaited<ReturnType<NonNullable<GuardianLinkApi['getConsentStatus']>>>) {
    return {
      issueGuardianLink: jest.fn(),
      revokeGuardianLinks: jest.fn(),
      openUrl: jest.fn(),
      getConsentStatus: jest.fn(async () => status),
    } as unknown as GuardianLinkApi;
  }

  it('aceitou e autorizou: as datas no fuso da escola', async () => {
    await renderWithTheme(
      <GuardianPageCard
        guardian={guardian}
        childrenNames={['Ana']}
        school={SCHOOL}
        api={cardApi({
          data: {
            termsAcceptedAt: '2026-11-18T02:00:00Z',
            whatsapp: { allowed: true, at: '2026-11-18T02:00:00Z' },
          },
          error: null,
        })}
      />,
    );
    expect(await screen.findByText('Termos: aceitos em 17/11')).toBeOnTheScreen();
    expect(screen.getByText('WhatsApp automático: autorizado em 17/11')).toBeOnTheScreen();
  });

  it('ainda não aceitou nem decidiu', async () => {
    await renderWithTheme(
      <GuardianPageCard
        guardian={guardian}
        childrenNames={['Ana']}
        school={SCHOOL}
        api={cardApi({ data: { termsAcceptedAt: null, whatsapp: null }, error: null })}
      />,
    );
    expect(await screen.findByText(/Termos: ainda não aceitos/)).toBeOnTheScreen();
    expect(screen.getByText('WhatsApp automático: não autorizado')).toBeOnTheScreen();
  });

  it('parou de receber: mostra quando', async () => {
    await renderWithTheme(
      <GuardianPageCard
        guardian={guardian}
        childrenNames={['Ana']}
        school={SCHOOL}
        api={cardApi({
          data: {
            termsAcceptedAt: '2026-11-10T15:00:00Z',
            whatsapp: { allowed: false, at: '2026-11-12T15:00:00Z' },
          },
          error: null,
        })}
      />,
    );
    expect(
      await screen.findByText('WhatsApp automático: não autorizado (parou em 12/11)'),
    ).toBeOnTheScreen();
  });
});

void act;
