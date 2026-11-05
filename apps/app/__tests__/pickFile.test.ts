import { getDocumentAsync } from 'expo-document-picker';
import { pickImportFile } from '../src/students/import/pickFile';

const mockDeleted: string[] = [];
const mockFiles = new Map<string, Uint8Array | Error>();

jest.mock('expo-document-picker', () => ({ getDocumentAsync: jest.fn() }));
jest.mock('expo-file-system', () => ({
  File: jest.fn().mockImplementation((uri: string) => ({
    uri,
    get exists() {
      return mockFiles.has(uri) && !mockDeleted.includes(uri);
    },
    delete: () => mockDeleted.push(uri),
    bytes: async () => {
      const content = mockFiles.get(uri);
      if (content instanceof Error) throw content;
      return content;
    },
  })),
}));

const pick = getDocumentAsync as jest.Mock;

function picked(name: string, uri = `file:///cache/DocumentPicker/${name}`, size = 10) {
  pick.mockResolvedValueOnce({ canceled: false, assets: [{ name, uri, size }] });
  return uri;
}

beforeEach(() => {
  mockDeleted.length = 0;
  mockFiles.clear();
  pick.mockReset();
});

describe('pickImportFile', () => {
  it('lê os bytes no aparelho e apaga a cópia do cache', async () => {
    const uri = picked('alunos.csv');
    mockFiles.set(uri, new Uint8Array([65, 66]));
    expect(await pickImportFile()).toEqual({
      status: 'picked',
      name: 'alunos.csv',
      bytes: new Uint8Array([65, 66]),
    });
    expect(mockDeleted).toEqual([uri]);
  });

  it('apaga a cópia também quando a leitura dá erro', async () => {
    const uri = picked('alunos.xlsx');
    mockFiles.set(uri, new Error('falhou'));
    const result = await pickImportFile();
    expect(result).toEqual({
      status: 'error',
      message:
        'Não conseguimos ler esse arquivo. Salve a planilha como .xlsx ou CSV e tente de novo.',
    });
    expect(mockDeleted).toEqual([uri]);
  });

  it('só aceita .xlsx, .csv e .txt: o resto nem é lido, e a cópia é apagada', async () => {
    const uri = picked('planilha-velha.xls');
    mockFiles.set(uri, new Uint8Array([1]));
    expect(await pickImportFile()).toEqual({
      status: 'error',
      message: 'Salve a planilha como .xlsx ou CSV e tente de novo.',
    });
    expect(mockDeleted).toEqual([uri]);
  });

  it('arquivo acima de 5 MB não é lido', async () => {
    const uri = picked('grande.xlsx', undefined, 6 * 1024 * 1024);
    mockFiles.set(uri, new Uint8Array([1]));
    const result = await pickImportFile();
    expect(result.status).toBe('error');
    expect(mockDeleted).toEqual([uri]);
  });

  it('pede só os tipos de planilha e texto ao seletor', async () => {
    pick.mockResolvedValueOnce({ canceled: true, assets: null });
    expect(await pickImportFile()).toEqual({ status: 'canceled' });
    const options = pick.mock.calls[0][0];
    expect(options).toMatchObject({ copyToCacheDirectory: true, multiple: false });
    expect(options.type).toEqual(
      expect.arrayContaining([
        'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
        'text/csv',
        'text/plain',
      ]),
    );
  });
});
