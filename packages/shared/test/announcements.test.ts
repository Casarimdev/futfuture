import { describe, expect, it } from 'vitest';
import {
  ANNOUNCEMENT_BODY_MAX,
  ANNOUNCEMENT_TEMPLATE,
  ANNOUNCEMENT_TITLE_MAX,
  TEMPLATE_VARIABLES,
  UNKNOWN_ERROR_MESSAGE,
  announcementAudience,
  announcementCopyText,
  announcementErrorMessage,
  announcementFormSchema,
  announcementRequestSchema,
  cleanAnnouncementBody,
  cleanAnnouncementTitle,
  nextSendingTime,
  renderAnnouncementNotice,
  textLength,
  zonedDateTime,
} from '../src';
import { SENDING_TIME_CASES } from './fixtures/sendingTimeCases';

const ROCKET = String.fromCodePoint(0x1f680);
const ID = '7d3f2a1e-4b5c-4d6e-8f90-a1b2c3d4e5f6';
const ID2 = '8e4a3b2f-5c6d-4e7f-9a01-b2c3d4e5f6a7';
const LINK = 'https://futfuture.example/r/abc123';

function request(overrides: Record<string, unknown> = {}) {
  return {
    schoolId: ID,
    requestId: ID2,
    title: 'Treino de sábado',
    body: 'Texto fictício.',
    classGroupIds: [],
    ...overrides,
  };
}

describe('nextSendingTime: mesma regra do banco (announcement_send_at)', () => {
  for (const c of SENDING_TIME_CASES) {
    it(c.label, () => {
      expect(nextSendingTime(c.timeZone, new Date(c.now)).toISOString()).toBe(c.expected);
    });
  }

  it('zonedDateTime acha o instante do relógio local', () => {
    expect(zonedDateTime('2026-11-16', '08:00', 'America/Sao_Paulo').toISOString()).toBe(
      '2026-11-16T11:00:00.000Z',
    );
    expect(zonedDateTime('2026-07-01', '08:00', 'Europe/Lisbon').toISOString()).toBe(
      '2026-07-01T07:00:00.000Z',
    );
  });
});

describe('limpeza e limites', () => {
  it('conta por letra: um emoji vale 1', () => {
    expect(textLength(ROCKET)).toBe(1);
    expect(ROCKET.length).toBe(2);
  });

  it('título: quebras, tab e espaços repetidos viram um espaço', () => {
    expect(cleanAnnouncementTitle('  Treino\n  de\tsábado  ')).toBe('Treino de sábado');
  });

  it('texto: \\r\\n e \\r viram \\n, tab vira espaço, pontas aparadas', () => {
    expect(cleanAnnouncementBody('  Linha um\r\nLinha\tdois\rTrês  \n')).toBe(
      'Linha um\nLinha dois\nTrês',
    );
  });

  it('aceita título e texto no limite com emoji', () => {
    const title = `${ROCKET}${'t'.repeat(ANNOUNCEMENT_TITLE_MAX - 1)}`;
    const body = `${ROCKET.repeat(750)}\n${'b'.repeat(ANNOUNCEMENT_BODY_MAX - 751)}`;
    const parsed = announcementRequestSchema.safeParse(request({ title, body }));
    expect(parsed.success).toBe(true);
  });

  it.each([
    ['título vazio', { title: '   ' }, 'Escreva um título.'],
    ['título longo', { title: 'a'.repeat(81) }, 'O título pode ter até 80 letras.'],
    ['texto vazio', { body: '\n \n' }, 'Escreva o texto do comunicado.'],
    ['texto longo', { body: 'b'.repeat(1501) }, 'O texto pode ter até 1500 letras.'],
    [
      'caractere de controle',
      { body: `Um${String.fromCharCode(7)}Dois` },
      'Tem um caractere que não dá para enviar. Apague e digite de novo.',
    ],
  ])('recusa %s', (_label, overrides, message) => {
    const parsed = announcementRequestSchema.safeParse(request(overrides));
    expect(parsed.success).toBe(false);
    expect(parsed.error?.issues[0]?.message).toBe(message);
  });

  it('turma repetida vira uma só; mais de 50 é recusado', () => {
    const parsed = announcementRequestSchema.parse(request({ classGroupIds: [ID, ID, ID2] }));
    expect(parsed.classGroupIds).toEqual([ID, ID2]);
    expect(
      announcementRequestSchema.safeParse(request({ classGroupIds: Array(51).fill(ID) })).success,
    ).toBe(false);
  });

  it('formulário: "escolher turmas" pede pelo menos uma', () => {
    const base = { title: 'Treino', body: 'Texto.', classGroupIds: [] };
    expect(announcementFormSchema.safeParse({ ...base, audience: 'school' }).success).toBe(true);
    const classes = announcementFormSchema.safeParse({ ...base, audience: 'classes' });
    expect(classes.success).toBe(false);
    expect(classes.error?.issues[0]).toMatchObject({
      path: ['classGroupIds'],
      message: 'Escolha pelo menos uma turma.',
    });
  });
});

describe('announcementAudience: o {turma} de cada responsável', () => {
  it.each([
    [['Sub-11'], false, 'a turma Sub-11'],
    [['Sub-13', 'Sub-11'], false, 'as turmas Sub-11 e Sub-13'],
    [['Sub-13', 'Sub-9', 'Sub-11'], false, 'as turmas Sub-11, Sub-13 e Sub-9'],
    [['Ávila', 'Bola', 'Azul'], false, 'as turmas Ávila, Azul e Bola'],
    [['A', 'B', 'C', 'D'], false, '4 turmas'],
    [[], true, 'toda a escola'],
    [['Sub-11'], true, 'toda a escola'],
  ] as const)('%j → %s', (names, whole, expected) => {
    expect(announcementAudience(names, whole)).toBe(expected);
  });

  it('nome da turma com quebra vira uma linha', () => {
    expect(announcementAudience(['Sub\n11'], false)).toBe('a turma Sub 11');
  });

  it('comunicado de turma sem turma do responsável é erro', () => {
    expect(() => announcementAudience([], false)).toThrow();
  });
});

describe('aviso aos responsáveis (modelo aprovado)', () => {
  const data = {
    guardianName: 'Maria Aparecida Souza',
    schoolName: 'Escolinha Fictícia FC',
    title: 'Treino de sábado cancelado',
    audience: 'a turma Sub-11',
    body: 'Por causa da chuva.\n\nNos vemos na terça.',
  };

  it('sem link (até a tarefa 17)', () => {
    expect(renderAnnouncementNotice(data, null).text).toBe(
      'Oi, Maria! Aqui é da Escolinha Fictícia FC. Tem comunicado novo para a turma Sub-11: Treino de sábado cancelado. Qualquer dúvida, é só falar.',
    );
  });

  it('com link, no fim', () => {
    const { text } = renderAnnouncementNotice(data, LINK);
    expect(text).toBe(
      `Oi, Maria! Aqui é da Escolinha Fictícia FC. Tem comunicado novo para a turma Sub-11: Treino de sábado cancelado. Para ler completo, acesse: ${LINK}`,
    );
    expect(text.endsWith(LINK)).toBe(true);
  });

  it('título com pontuação não ganha ponto a mais; vírgula no fim sai', () => {
    expect(renderAnnouncementNotice({ ...data, title: 'Reunião amanhã?' }, null).text).toContain(
      ': Reunião amanhã? Qualquer dúvida',
    );
    expect(renderAnnouncementNotice({ ...data, title: 'Atenção,' }, null).text).toContain(
      ': Atenção. Qualquer dúvida',
    );
  });

  it('variáveis numa linha só, sem chave sobrando', () => {
    const { text, subject } = renderAnnouncementNotice(
      { ...data, title: 'Treino\nnovo', schoolName: 'Escola\nX' },
      LINK,
    );
    expect(text).not.toMatch(/[\n{}]/);
    expect(subject).toBe('Comunicado da Escola X: Treino novo');
  });

  it('e-mail: o aviso, uma linha em branco e o texto completo', () => {
    const { text, emailText, subject } = renderAnnouncementNotice(data, null);
    expect(emailText).toBe(`${text}\n\nPor causa da chuva.\n\nNos vemos na terça.`);
    expect(subject).toBe('Comunicado da Escolinha Fictícia FC: Treino de sábado cancelado');
  });

  it('os modelos só usam variáveis conhecidas e não têm emoji nem quebra de linha', () => {
    for (const template of Object.values(ANNOUNCEMENT_TEMPLATE)) {
      for (const [, name] of template.matchAll(/\{([a-z_]+)\}/g)) {
        expect(TEMPLATE_VARIABLES as readonly string[]).toContain(name);
      }
      expect(template).not.toMatch(/\n|\p{Extended_Pictographic}/u);
    }
    expect(ANNOUNCEMENT_TEMPLATE.withoutLink).not.toContain('{link}');
    expect(ANNOUNCEMENT_TEMPLATE.withLink.endsWith('{link}')).toBe(true);
  });
});

describe('texto de copiar e erros', () => {
  it('título em negrito do WhatsApp e o texto completo', () => {
    expect(announcementCopyText(' Treino ', 'Linha um\r\nLinha dois ')).toBe(
      '*Treino*\n\nLinha um\nLinha dois',
    );
  });

  it('mensagens por código; desconhecido vira a mensagem genérica', () => {
    expect(announcementErrorMessage('announcement_no_recipients')).toBe(
      'Essas turmas ainda não têm alunos com responsável.',
    );
    expect(announcementErrorMessage('class_group_archived')).toBe(
      'Uma das turmas foi arquivada. Escolha outra.',
    );
    expect(announcementErrorMessage('announcement_not_scheduled')).toBe(
      'Esse comunicado já foi enviado e não pode mais ser cancelado.',
    );
    expect(announcementErrorMessage('xyz')).toBe(UNKNOWN_ERROR_MESSAGE);
    expect(announcementErrorMessage(null)).toBe(UNKNOWN_ERROR_MESSAGE);
  });
});
