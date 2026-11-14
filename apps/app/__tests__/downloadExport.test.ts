import { XLSX_MIME_TYPE } from '@futfuture/shared';
import { isAvailableAsync, shareAsync } from 'expo-sharing';
import { Platform } from 'react-native';
import { downloadExport } from '../src/finance/downloadExport';

const mockWritten: { uri: string; content: unknown }[] = [];

jest.mock('expo-sharing', () => ({ isAvailableAsync: jest.fn(), shareAsync: jest.fn() }));
jest.mock('expo-file-system', () => ({
  Paths: { cache: 'file:///cache' },
  File: jest.fn().mockImplementation((dir: string, name: string) => {
    const uri = `${dir}/${name}`;
    return {
      uri,
      exists: false,
      delete: jest.fn(),
      create: jest.fn(),
      write: async (content: unknown) => {
        mockWritten.push({ uri, content });
      },
    };
  }),
}));

const bytes = new Uint8Array([80, 75, 3, 4]);
const name = 'futfuture-escola-2026-11-14.xlsx';
const originalOS = Platform.OS;

function setOS(os: typeof Platform.OS) {
  Object.defineProperty(Platform, 'OS', { value: os, configurable: true });
}

beforeEach(() => {
  mockWritten.length = 0;
  jest.mocked(isAvailableAsync).mockReset().mockResolvedValue(true);
  jest.mocked(shareAsync).mockReset().mockResolvedValue(undefined);
});
afterEach(() => setOS(originalOS));

describe('downloadExport', () => {
  it('celular: grava os bytes no cache e abre o compartilhar como .xlsx', async () => {
    setOS('android');
    expect(await downloadExport(bytes, name)).toBeNull();
    expect(mockWritten).toEqual([{ uri: `file:///cache/${name}`, content: bytes }]);
    expect(shareAsync).toHaveBeenCalledWith(`file:///cache/${name}`, {
      mimeType: XLSX_MIME_TYPE,
      UTI: 'org.openxmlformats.spreadsheetml.sheet',
      dialogTitle: 'Dados da escola',
    });
  });

  it('celular sem compartilhar: a frase de exportar pelo computador', async () => {
    setOS('ios');
    jest.mocked(isAvailableAsync).mockResolvedValue(false);
    expect(await downloadExport(bytes, name)).toBe(
      'Este aparelho não deixa compartilhar arquivos. Exporte pelo computador.',
    );
    expect(mockWritten).toEqual([]);
  });

  it('falha ao gravar: a frase de tentar de novo, sem erro técnico', async () => {
    setOS('android');
    jest.mocked(shareAsync).mockRejectedValue(new Error('E_SHARING'));
    expect(await downloadExport(bytes, name)).toBe('Não deu para gerar o arquivo. Tente de novo.');
  });
});
