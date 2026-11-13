import { buildTemplateCsv } from '@futfuture/shared';
import { fireEvent, screen, waitFor, within } from 'expo-router/testing-library';
import { postApi } from '../src/lib/api';
import { pickImportFile } from '../src/students/import/pickFile';
import { renderApp } from '../test/renderApp';
import { supabaseMock } from '../test/supabaseMock';

jest.mock('../src/lib/supabase');
jest.mock('../src/students/import/pickFile', () => ({ pickImportFile: jest.fn() }));
jest.mock('../src/lib/api', () => ({ postApi: jest.fn() }));

const {
  mockReset,
  mockSession,
  mockSetClassGroups,
  mockSetSchool,
  mockSetSession,
  mockSetStudents,
} = supabaseMock;

const pick = pickImportFile as jest.Mock;
const post = postApi as jest.Mock;

const SUB9 = { id: 'sub9', name: 'Sub-9', category: 'Sub-9' };
const SUB11 = { id: 'sub11', name: 'Sub-11 Manhã', category: 'Sub-11' };

const HEADER = 'Nome do aluno;Nome do responsável;Telefone do responsável (WhatsApp);Turma';

function csvFile(lines: string[], name = 'alunos.csv') {
  pick.mockResolvedValueOnce({
    status: 'picked',
    name,
    bytes: new TextEncoder().encode(lines.join('\r\n')),
  });
}

beforeEach(() => {
  mockReset();
  pick.mockReset();
  post.mockReset();
  mockSetSession(mockSession());
  mockSetSchool({ id: 'escola-a', name: 'Escolinha Bola de Ouro' });
  mockSetClassGroups([SUB9, SUB11, { id: 'velha', name: 'Antiga', active: false }]);
});

async function openImport() {
  const app = await renderApp('/');
  await fireEvent.press(await screen.findByRole('tab', { name: 'Alunos' }));
  await fireEvent.press(await screen.findByRole('button', { name: 'Importar planilha' }));
  await screen.findByRole('header', { name: 'Importar alunos' });
  return app;
}

async function chooseFile() {
  await fireEvent.press(await screen.findByRole('button', { name: 'Escolher a planilha' }));
}

describe('importar alunos', () => {
  it('planilha reconhecida: vai direto para a prévia, importa e mostra o resultado', async () => {
    csvFile([
      HEADER,
      'Ana Souza;Rita Souza;(12) 99123-4001;sub-9',
      'Bia Lima;Paula Lima;12991234002;SUB-11 manha',
    ]);
    post.mockResolvedValueOnce({
      data: {
        importId: 'imp-1',
        results: [
          { line: 2, status: 'created' },
          { line: 3, status: 'created' },
        ],
      },
      error: null,
    });
    await openImport();
    await chooseFile();

    await screen.findByRole('header', { name: 'Confira antes de importar' });
    expect(screen.queryByText(/Diga onde está cada informação/)).toBeNull();
    expect(screen.getByLabelText('2 alunos para entrar')).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Escolher outra planilha' })).toBeTruthy();

    await fireEvent.press(screen.getByRole('button', { name: 'Importar 2 alunos' }));
    await screen.findByRole('header', { name: 'Importação concluída' });
    expect(screen.getByLabelText('2 alunos importados')).toBeTruthy();

    // Só as linhas já lidas vão para a API, com a turma casada sem acento nem maiúsculas.
    expect(post).toHaveBeenCalledWith('/imports/students', {
      schoolId: 'escola-a',
      source: 'csv',
      rows: [
        {
          line: 2,
          name: 'Ana Souza',
          guardianName: 'Rita Souza',
          guardianPhone: '+5512991234001',
          classGroupId: 'sub9',
          birthDate: null,
        },
        {
          line: 3,
          name: 'Bia Lima',
          guardianName: 'Paula Lima',
          guardianPhone: '+5512991234002',
          classGroupId: 'sub11',
          birthDate: null,
        },
      ],
      rejected: [],
    });
  });

  it('falta coluna obrigatória: mostra o mapeamento e só segue com ela escolhida', async () => {
    csvFile(['Aluno;Contato;Obs', 'Ana Souza;12991234001;Rita Souza']);
    await openImport();
    await chooseFile();

    await screen.findByText(/Diga onde está cada informação/);
    const continueButton = screen.getByRole('button', { name: 'Continuar' });
    expect(continueButton).toBeDisabled();
    expect(screen.getByText(/Falta escolher: Nome do responsável/)).toBeTruthy();

    const guardian = screen.getByLabelText('Nome do responsável (obrigatória)');
    await fireEvent.press(within(guardian).getByRole('radio', { name: /Obs/ }));
    await fireEvent.press(screen.getByRole('button', { name: 'Continuar' }));

    // Sem coluna de turma: uma turma para todos.
    await screen.findByLabelText('A lista não diz a turma. Em qual turma ficam todos?');
  });

  it('turma que não existe: sugere a da mesma categoria e o dono confirma ou deixa sem turma', async () => {
    csvFile([
      HEADER,
      'Ana Souza;Rita Souza;12991234001;Sub-11',
      'Bia Lima;Paula Lima;12991234002;Escolinha Sábado',
    ]);
    await openImport();
    await chooseFile();

    const suggested = await screen.findByLabelText(
      '"Sub-11" (1 aluno) · sugerimos a turma da mesma categoria',
    );
    expect(within(suggested).getByRole('radio', { name: /Sub-11 Manhã/ })).toBeChecked();
    const unknown = screen.getByLabelText('"Escolinha Sábado" (1 aluno)');
    expect(screen.getByRole('button', { name: 'Continuar' })).toBeDisabled();

    await fireEvent.press(within(unknown).getByRole('radio', { name: 'Sem turma' }));
    await fireEvent.press(screen.getByRole('button', { name: 'Continuar' }));
    await screen.findByLabelText('2 alunos para entrar');
  });

  it('linhas com problema vêm primeiro, com o motivo, e corrigir na tela tira o erro', async () => {
    csvFile([
      HEADER,
      'Ana Souza;Rita Souza;12991234001;Sub-9',
      'Maria 2;Paula Lima;1234;Sub-9',
      'Caio Reis;Lia Reis;12991234003;Sub-9',
    ]);
    await openImport();
    await chooseFile();

    await screen.findByLabelText('1 linha com problema');
    expect(screen.getByLabelText('2 alunos para entrar')).toBeTruthy();

    const problem = screen.getByRole('button', { name: /^Maria 2, Linha 3 · Com problema/ });
    expect(problem.props.accessibilityLabel).toMatch(/Telefone não reconhecido/);
    expect(
      within(problem).getByTestId('row-status-error', { includeHiddenElements: true }),
    ).toBeTruthy();

    // As prontas ficam numa seção fechada, depois das com problema.
    const labels = screen.getAllByRole('button').map((b) => String(b.props.accessibilityLabel));
    expect(labels.findIndex((l) => l.startsWith('Maria 2'))).toBeLessThan(
      labels.findIndex((l) => l.startsWith('Ver as outras linhas (2)')),
    );

    await fireEvent.press(problem);
    await fireEvent.changeText(screen.getByLabelText('Nome do aluno'), 'Maria Lima');
    await fireEvent.changeText(
      screen.getByLabelText('Telefone do responsável (WhatsApp)'),
      '12991234002',
    );
    await fireEvent.press(screen.getByRole('button', { name: 'Salvar a linha' }));

    await screen.findByLabelText('3 alunos para entrar');
    expect(screen.queryByLabelText('1 linha com problema')).toBeNull();
  });

  it('linha com problema que fica: vai só como linha e código, e aparece no resultado', async () => {
    csvFile([
      HEADER,
      'Ana Souza;Rita Souza;12991234001;Sub-9',
      'Maria 2;Paula Lima;12991234002;Sub-9',
    ]);
    post.mockResolvedValueOnce({
      data: { importId: 'imp-1', results: [{ line: 2, status: 'created' }] },
      error: null,
    });
    await openImport();
    await chooseFile();

    await fireEvent.press(await screen.findByRole('button', { name: 'Importar 1 aluno' }));
    await screen.findByRole('header', { name: 'Importação concluída' });
    expect(post.mock.calls[0][1].rejected).toEqual([{ line: 3, code: 'name_invalid' }]);
    expect(JSON.stringify(post.mock.calls[0][1].rejected)).not.toContain('Maria');
    expect(screen.getByLabelText('1 linha não entrou')).toBeTruthy();
    expect(screen.getByText('Linha 3')).toBeTruthy();
  });

  it('aluno já cadastrado (mesmo nome e telefone) não entra de novo', async () => {
    mockSetStudents([
      {
        name: 'Ana Souza',
        guardian: { name: 'Rita Souza', phone: '+5512991234001' },
        classGroupIds: ['sub9'],
      },
    ]);
    csvFile([HEADER, 'ANA SOUZA;Rita Souza;(12) 99123-4001;Sub-9']);
    await openImport();
    await chooseFile();

    await screen.findByLabelText('1 aluno já cadastrado');
    expect(screen.getByLabelText('0 alunos para entrar')).toBeTruthy();
    expect(screen.queryByRole('button', { name: /^Importar/ })).toBeNull();
    expect(
      screen.getByText(
        'Não há nada novo para importar: todos os alunos desta lista já estão cadastrados.',
      ),
    ).toBeTruthy();
    await fireEvent.press(screen.getByRole('button', { name: 'Ver os alunos' }));
    await screen.findByRole('header', { name: 'Alunos' });
    expect(post).not.toHaveBeenCalled();
  });

  it('o modelo baixado, com as linhas de exemplo esquecidas: ignora e avisa', async () => {
    pick.mockResolvedValueOnce({
      status: 'picked',
      name: 'modelo.csv',
      bytes: new TextEncoder().encode(
        buildTemplateCsv() + 'Ana Souza;Rita Souza;12991234001;Sub-9;;150,00\r\n',
      ),
    });
    await openImport();
    await chooseFile();

    // As linhas de exemplo não entram nem perguntam pela turma delas.
    await screen.findByLabelText('1 aluno para entrar');
    expect(screen.getByText('As linhas de exemplo do modelo foram ignoradas.')).toBeTruthy();
    expect(
      screen.getByText(
        'Os valores de mensalidade não entram aqui. Depois de importar os alunos, use Importar mensalidades com a mesma planilha.',
      ),
    ).toBeTruthy();
  });

  it('linha com aviso conta entre as que entram, entre parênteses, sem somar duas vezes', async () => {
    csvFile([
      HEADER,
      'Ana Souza;Rita Souza;12991234001;Sub-9',
      'Bia;Paula Lima;12991234002;Sub-9',
      'Caio Reis;Lia Reis;12991234003;Sub-9',
    ]);
    await openImport();
    await chooseFile();

    await screen.findByLabelText('3 alunos para entrar (1 com aviso)');
    expect(screen.queryByLabelText(/linha com aviso/)).toBeNull();
    expect(screen.getByRole('button', { name: 'Importar 3 alunos' })).toBeTruthy();
  });

  it('mais de 500 linhas: avisa quantas são e não vai para a prévia', async () => {
    csvFile([
      HEADER,
      ...Array.from(
        { length: 612 },
        (_, i) => `Aluno Teste;Rita Souza;1299${String(1000000 + i)};Sub-9`,
      ),
    ]);
    await openImport();
    await chooseFile();

    await screen.findByText(
      'A planilha tem 612 linhas; o limite é 500 por vez. Divida em partes e importe uma de cada vez.',
    );
    expect(screen.queryByRole('header', { name: 'Confira antes de importar' })).toBeNull();
  });

  it('arquivo que não é planilha: mensagem clara, continua na escolha', async () => {
    pick.mockResolvedValueOnce({
      status: 'error',
      message: 'Salve a planilha como .xlsx ou CSV e tente de novo.',
    });
    await openImport();
    await chooseFile();
    await screen.findByText('Salve a planilha como .xlsx ou CSV e tente de novo.');
    expect(screen.getByRole('button', { name: 'Escolher a planilha' })).toBeTruthy();
  });

  it('lista colada do WhatsApp, com turma para todos', async () => {
    await openImport();
    await fireEvent.press(await screen.findByRole('button', { name: 'Colar uma lista' }));
    await fireEvent.changeText(
      screen.getByLabelText('Lista de alunos'),
      'João Silva - (12) 99123-4001 - mãe Maria Silva\nBia Lima, 12991234002, pai José Lima',
    );
    await fireEvent.press(screen.getByRole('button', { name: 'Ler a lista' }));

    const all = await screen.findByLabelText('A lista não diz a turma. Em qual turma ficam todos?');
    await fireEvent.press(within(all).getByRole('radio', { name: 'Sub-9' }));
    await fireEvent.press(screen.getByRole('button', { name: 'Continuar' }));
    await screen.findByLabelText('2 alunos para entrar');
    expect(screen.getByRole('button', { name: 'Colar outra lista' })).toBeTruthy();
    expect(screen.queryByRole('button', { name: 'Escolher outra planilha' })).toBeNull();
  });

  it('erro da API vira frase, e dá para tentar de novo', async () => {
    csvFile([HEADER, 'Ana Souza;Rita Souza;12991234001;Sub-9']);
    post.mockResolvedValueOnce({ data: null, error: { status: 403, code: 'forbidden' } });
    await openImport();
    await chooseFile();
    await fireEvent.press(await screen.findByRole('button', { name: 'Importar 1 aluno' }));
    await screen.findByText('Só o dono ou um administrador pode importar alunos.');
    await waitFor(() =>
      expect(screen.getByRole('button', { name: 'Importar 1 aluno' })).not.toBeDisabled(),
    );
  });

  it('mostra as colunas do modelo com exemplo fictício, para quem monta sozinho', async () => {
    await openImport();
    await screen.findByText('Telefone do responsável (WhatsApp)');
    expect(screen.getByText('Obrigatória · ex.: Exemplo Lucas Andrade')).toBeTruthy();
    expect(screen.getByText('Opcional · ex.: 10/05/2016')).toBeTruthy();
  });
});
