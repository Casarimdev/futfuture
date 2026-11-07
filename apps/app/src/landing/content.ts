import { landingSampleSchoolColor } from '../theme/devSamples';

// Textos da landing pública, copiados do desenho aprovado (docs/design/landing/landing.dc.html).
// Posicionamento (decisão do Lucas, 06/11): gestão para escolinhas esportivas, foco atual em
// futebol infantil. Sem cidade, sem academia, sem número inventado: só fatos do produto.
// Os nomes dos alunos e da escola são fictícios.

export const SECTION_IDS = ['como', 'recursos', 'pais', 'perguntas'] as const;
export type SectionId = (typeof SECTION_IDS)[number] | 'piloto' | 'fechamento';

export const NAV_LINKS: { id: SectionId; label: string }[] = [
  { id: 'como', label: 'Como funciona' },
  { id: 'recursos', label: 'Recursos' },
  { id: 'pais', label: 'Para os pais' },
  { id: 'perguntas', label: 'Perguntas' },
];

export const HERO = {
  pill: 'Gestão para escolinhas esportivas',
  title: 'Sua escolinha recebendo em dia.',
  titleAccent: 'Sem planilha e sem correr atrás de pai.',
  lead: 'Suba a planilha de alunos que você já tem, faça a chamada em 30 segundos na beira do campo e saiba na hora quem sumiu dos treinos. Os pais acompanham tudo sem instalar nada.',
  primary: 'Quero ser escolinha piloto',
  secondary: 'Ver como funciona',
  checks: [
    '2 meses grátis no piloto',
    'Implantação acompanhada de perto',
    'Seus dados exportáveis em planilha',
  ],
};

export interface DemoStudent {
  id: string;
  name: string;
  streak: number;
}

/** Chamada de demonstração do hero. Isaac começa faltando, como no desenho. */
export const DEMO_ATTENDANCE = {
  date: 'CHAMADA · QUI, 6 NOV',
  classGroup: 'Sub-9 manhã',
  time: '8h às 9h',
  live: 'AO VIVO',
  hint: 'Toque no aluno que faltou',
  save: 'Salvar chamada',
  saved: 'Chamada salva',
  redo: 'Refazer chamada',
  allPresent: 'Todos presentes · sequências atualizadas',
  /** Resumo depois de salvar: quem faltou e a mensagem pronta (dados fictícios). */
  absentSummary: (names: string[]) =>
    `${names.join(' e ')} ${names.length === 1 ? 'faltou' : 'faltaram'} · mensagem pronta para os pais`,
  tryIt: 'Experimente: toque nos alunos',
  initiallyAbsent: ['is'],
  students: [
    { id: 'al', name: 'Arthur Lima', streak: 24 },
    { id: 'hd', name: 'Helena Duarte', streak: 19 },
    { id: 'is', name: 'Isaac Costa', streak: 0 },
    { id: 'dr', name: 'Davi Rocha', streak: 17 },
    { id: 'sp', name: 'Sofia Pinto', streak: 5 },
    { id: 'tb', name: 'Theo Barbosa', streak: 0 },
  ] satisfies DemoStudent[],
};

export const HERO_TOAST = {
  title: 'Pix recebido',
  detail: 'Carla pagou a mensalidade · R$ 150,00',
};

export const HERO_STREAK = {
  title: 'Maior sequência da turma',
  count: 24,
  detail: 'Arthur não falta desde agosto',
};

export const SPORTS = [
  'Futebol de campo',
  'Futsal',
  'Fut7',
  'Sub-7',
  'Sub-9',
  'Sub-11',
  'Sub-13',
  'Sub-15',
  'Sub-17',
];

export const PROBLEM = {
  eyebrow: 'O DIA A DIA DO DONO',
  title: 'Quem cuida da escolinha não deveria passar o mês cobrando no WhatsApp.',
  /** Rótulo do verso dos cartões (a resposta do FUTFuture). */
  answerLabel: 'COM O FUTFUTURE',
  flipHint: 'Toque para ver a solução',
  items: [
    {
      tone: 'danger',
      title: 'Horas cobrando pai',
      text: 'Mensagem por mensagem, conferindo extrato e pedindo comprovante.',
      answer: {
        title: 'Cobrança no automático',
        text: 'O pai recebe a cobrança e o lembrete no WhatsApp e paga no Pix. Você só acompanha.',
        soon: true,
      },
    },
    {
      tone: 'warning',
      title: 'Mensalidade que atrasa',
      text: 'O pai esquece, o mês vira, e o caixa da escolinha sente.',
      answer: {
        title: 'Lembrete antes de atrasar',
        text: 'Aviso no WhatsApp antes do vencimento e no dia, para quem paga no Pix comum.',
        soon: true,
      },
    },
    {
      tone: 'brand',
      title: 'Aluno que some',
      text: 'Faltou duas, três semanas, e ninguém percebe até ele sair.',
      answer: {
        title: 'O sumido aparece no painel',
        text: 'Faltou aos últimos treinos? Ele aparece no início, com a mensagem pronta para os pais.',
        soon: false,
      },
    },
  ],
} as const;

export const HOW_IT_WORKS = {
  eyebrow: 'COMO FUNCIONA',
  title: 'Do caderno ao sistema numa tarde.',
  steps: [
    {
      number: '01',
      title: 'Crie a escolinha',
      text: 'Nome, telefone e as turmas com os dias de treino. Pelo celular ou pelo computador.',
    },
    {
      number: '02',
      title: 'Suba a planilha que você já tem',
      text: 'Excel, Google Planilhas ou a lista copiada do WhatsApp. Irmãos ficam ligados ao mesmo responsável sozinhos.',
    },
    {
      number: '03',
      title: 'Faça a chamada e acompanhe',
      text: 'Todos começam presentes, um toque marca a falta. Funciona até sem sinal no campo.',
    },
  ],
  /** Telas do celular que acompanha os passos (dados fictícios). */
  screens: {
    school: {
      title: 'Nova escolinha',
      fields: [
        { label: 'Nome da escolinha', value: 'Escolinha Craque' },
        { label: 'Modalidade', value: 'Futebol de campo' },
      ],
      classesLabel: 'Turmas',
      classes: ['Sub-9 · ter e qui, 8h', 'Sub-11 · seg e qua, 17h'],
      action: 'Criar escolinha',
    },
    import: {
      title: 'Importar planilha',
      file: 'alunos.xlsx',
      summary: '3 prontos · 1 para conferir',
      action: 'Importar alunos',
    },
    attendance: {
      title: 'Chamada',
      summary: 'Sub-9 manhã',
    },
  },
  /** Placar: os números do produto. `from` é de onde a contagem parte ao aparecer. */
  scoreboardLabel: 'O PLACAR DO FUTFUTURE',
  facts: [
    {
      value: 30,
      from: 0,
      unit: 's',
      text: 'para a chamada de uma turma de 15 alunos',
      a11y: '30 segundos',
    },
    {
      value: 3,
      from: 0,
      unit: 'min',
      text: 'para importar uma planilha de 100 alunos',
      a11y: '3 minutos',
    },
    { value: 0, from: 9, unit: '', text: 'aplicativos para os pais instalarem', a11y: 'Zero' },
  ],
};

export const FEATURES = {
  eyebrow: 'RECURSOS',
  title: 'Feito para a rotina de uma escolinha esportiva.',
  lead: 'O professor faz a chamada. O pai paga e acompanha. O dono vê tudo num painel só.',
  dashboard: {
    title: 'Painel da escolinha',
    text: 'Alunos ativos, presença da semana, treinos de hoje e quem precisa de atenção, assim que você abre.',
    chartLabel: 'Presença da semana',
    chartValue: '91%',
    /** Presença de segunda a sexta (fração); sábado ainda sem treino. Hoje é o dia em destaque. */
    bars: [0.8, 0.95, 0.7, 0.88, 0.6],
    days: ['Segunda', 'Terça', 'Quarta', 'Quinta', 'Sexta'],
    weekLabel: 'Semana',
    today: 1,
  },
  import: {
    title: 'Importe a planilha',
    text: 'Telefones em qualquer formato, linhas com erro apontadas para corrigir na hora.',
    rows: [
      { name: 'João Conceição', ok: true },
      { name: "Ana-Luísa D'Ávila", ok: true },
      { name: 'Lucas Peçanha', ok: true },
      { name: 'Davi Rocha', ok: false },
    ],
    ready: 'Pronto',
    check: 'Conferir telefone',
  },
  streak: {
    title: 'Sequência de presença',
    text: 'Cada treino seguido acende o foguinho. A criança quer manter, o pai acompanha.',
    count: 12,
    detail: 'seguidos sem faltar',
  },
  missing: {
    title: 'Quem sumiu dos treinos',
    text: 'Faltou aos últimos treinos? Aparece no painel com a mensagem pronta para os pais no WhatsApp.',
    students: [
      { name: 'Gael Ferreira', classGroup: 'Sub-11' },
      { name: 'Noah Carvalho', classGroup: 'Sub-13' },
    ],
    action: 'Mandar mensagem aos pais',
    hide: 'Fechar mensagem',
    /** Responsável fictício do Gael, para a prévia da mensagem do produto. */
    guardian: 'Marina Ferreira',
  },
  pix: {
    title: 'Pix Automático',
    text: 'O pai autoriza uma vez e a mensalidade cai todo mês, com lembrete no WhatsApp para quem paga no Pix comum.',
  },
  parents: {
    title: 'Página dos pais com a cara da sua escolinha',
    text: 'O pai abre o link no WhatsApp e vê a cor e o escudo da escolinha, a mensalidade e a presença do filho. Sem baixar nada.',
    monthLabel: 'Mensalidade de novembro',
    amountCents: 15000,
    pay: 'Pagar com Pix',
    attendance: 'Presença no mês: 7 de 8',
    tryColors: 'Experimente a cor do seu clube:',
  },
  soon: 'Em breve',
};

/**
 * Escola fictícia da demonstração da página dos pais. A cor é um dado da escola (como a que vem
 * do banco), não do design system: passa pelo SchoolThemeProvider como em produção.
 */
export const DEMO_SCHOOL = { name: 'Escolinha Craque', color: landingSampleSchoolColor };

export type AudienceKey = 'dono' | 'professor' | 'pais';

export const AUDIENCE = {
  eyebrow: 'PARA TODO MUNDO DA ESCOLINHA',
  title: 'Cada um vê só o que precisa.',
  tabsLabel: 'Para quem',
  /** Telas do celular de cada aba (dados fictícios, os mesmos do resto da página). */
  screens: {
    dashboardLabel: 'INÍCIO',
    attendanceLabel: 'Presença da semana',
    todayLabel: 'Treinos de hoje',
    missingLabel: 'Sumiram dos treinos',
    parentsLabel: 'PÁGINA DO RESPONSÁVEL',
    child: 'Arthur Lima',
  },
  order: ['dono', 'professor', 'pais'] as AudienceKey[],
  tabs: {
    dono: {
      label: 'Dono da escolinha',
      shortLabel: 'Dono',
      title: 'Para o dono: o mês inteiro numa tela',
      items: [
        'Alunos, turmas e responsáveis organizados, com irmãos ligados ao mesmo pai',
        'Presença da semana e quem sumiu dos treinos, com mensagem pronta para os pais',
        'Quanto entrou no mês e quem está atrasado (com o financeiro, em breve)',
        'Tudo exportável em planilha quando você quiser: os dados são da escolinha',
      ],
    },
    professor: {
      label: 'Professor',
      shortLabel: 'Professor',
      title: 'Para o professor: a chamada em 30 segundos',
      items: [
        'Abre a turma do horário e todos já começam presentes',
        'Um toque marca falta; segurar marca falta justificada',
        'Funciona sem sinal no campo e envia quando a internet voltar',
        'Vê a sequência de cada aluno e incentiva quem não falta',
      ],
    },
    pais: {
      label: 'Pais',
      shortLabel: 'Pais',
      title: 'Para os pais: sem baixar aplicativo',
      items: [
        'Recebem a cobrança e o lembrete pelo WhatsApp (em breve)',
        'Pagam no Pix e veem o recibo na hora (em breve)',
        'Acompanham a presença e a sequência do filho',
        'Veem a cor e o escudo da escolinha, não a nossa marca',
      ],
    },
  } satisfies Record<
    AudienceKey,
    { label: string; shortLabel: string; title: string; items: string[] }
  >,
};

export const TRUST = {
  eyebrow: 'CONFIANÇA',
  title: 'Dados de criança tratados com o cuidado que merecem.',
  items: [
    {
      icon: 'shield',
      title: 'Privacidade desde o cadastro',
      text: 'Coletamos só o necessário. Cada pai vê apenas o próprio filho, e o professor não vê dados dos responsáveis.',
    },
    {
      icon: 'download',
      title: 'Os dados são da escolinha',
      text: 'Exporte alunos, turmas e cobranças em planilha quando quiser. Nada fica preso.',
    },
    {
      icon: 'wifi',
      title: 'Funciona até sem sinal',
      text: 'A chamada fica guardada no celular e é enviada sozinha quando a internet voltar.',
    },
  ],
} as const;

/** Ficha de aluno da demonstração de confiança (dados fictícios; o telefone fica mascarado). */
export const TRUST_DEMO = {
  title: 'Ficha do aluno',
  viewAs: 'Ver como',
  roles: { owner: 'Dono', coach: 'Professor' },
  student: { name: 'Arthur Lima', classGroup: 'Sub-9 manhã' },
  fields: {
    classGroup: 'Turma',
    guardian: 'Responsável',
    whatsapp: 'WhatsApp',
  },
  guardian: 'Carla Lima',
  whatsapp: '•• ••••• 4567',
  hidden: 'Oculto para o professor',
  signal: 'Sinal no campo',
  signalStates: { on: 'Com sinal', off: 'Sem sinal' },
  savedOffline: 'Chamada salva no celular · envia quando o sinal voltar',
  sent: 'Chamada enviada',
  idle: 'Chamada de hoje feita',
};

export const PILOT = {
  eyebrow: 'PROGRAMA DE ESCOLINHAS FUNDADORAS',
  title: 'Seja uma das 10 primeiras escolinhas.',
  text: '2 meses grátis e implantação acompanhada: a gente sobe a planilha com você e treina sua equipe.',
};

export const FAQ = {
  title: 'Perguntas frequentes',
  items: [
    {
      q: 'Os pais precisam baixar algum aplicativo?',
      a: 'Não. O pai recebe um link pelo WhatsApp e abre no navegador do celular. Quem baixa o app é o dono e o professor, se quiserem: também dá para usar pelo computador.',
    },
    {
      q: 'Minha planilha é bagunçada. Dá para importar?',
      a: 'Dá. O FUTFuture reconhece as colunas mais comuns, aceita telefone em qualquer formato e aponta as linhas com problema para você corrigir na própria tela, sem perder as que estão certas.',
    },
    {
      q: 'A chamada funciona sem internet no campo?',
      a: 'Funciona. A lista da turma fica guardada no celular, a chamada é salva no aparelho e enviada sozinha quando a internet voltar.',
    },
    {
      q: 'Preciso ter CNPJ?',
      a: 'Para usar o FUTFuture, não. O Pix Automático é uma regra do Banco Central e exige CNPJ; escolinha no CPF recebe por Pix comum, com os lembretes no WhatsApp.',
    },
    {
      q: 'Quanto custa?',
      a: 'O piloto é gratuito por 2 meses. Antes de terminar, você vê o preço e decide se continua. Seus dados podem ser exportados em planilha a qualquer momento.',
    },
  ],
};

/** Fechamento depois do FAQ: o último convite, com o mesmo contato do programa de fundadoras. */
export const CLOSING = {
  eyebrow: 'APITO FINAL',
  title: 'Pronto para tirar a escolinha do caderno?',
  text: '2 meses grátis e implantação acompanhada para as 10 primeiras escolinhas.',
};

export const FOOTER = {
  links: ['Termos de uso', 'Privacidade', 'Contato'],
  copyright: (year: number) => `© ${year} FUTFuture`,
};

export const SEO = {
  title: 'FUTFuture · Gestão para escolinhas esportivas',
  description:
    'Mensalidades em dia, chamada em 30 segundos na beira do campo e os pais acompanhando sem instalar nada. Gestão para escolinhas esportivas, com foco em futebol infantil.',
};
