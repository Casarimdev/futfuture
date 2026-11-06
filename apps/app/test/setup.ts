// Carregado antes de cada arquivo de teste do app (jest.setupFiles no package.json).
// O armazenamento do aparelho não existe no Jest: AsyncStorage em memória (mock oficial),
// SecureStore num Map e bytes aleatórios do Node. Um teste pode trocar com jest.mock próprio.
import { randomBytes as mockRandomBytes } from 'node:crypto';

jest.mock('@react-native-async-storage/async-storage', () =>
  jest.requireActual('@react-native-async-storage/async-storage/jest/async-storage-mock'),
);

jest.mock('expo-secure-store', () => {
  const store = new Map<string, string>();
  return {
    getItemAsync: jest.fn(async (key: string) => store.get(key) ?? null),
    setItemAsync: jest.fn(async (key: string, value: string) => {
      store.set(key, value);
    }),
    deleteItemAsync: jest.fn(async (key: string) => {
      store.delete(key);
    }),
  };
});

jest.mock('expo-crypto', () => ({
  getRandomBytes: (size: number) => new Uint8Array(mockRandomBytes(size)),
}));

// Ver test/motionPrefs.ts.
jest.mock('../src/theme/reducedMotion', () => ({
  useReducedMotion: () =>
    (jest.requireActual('./motionPrefs') as typeof import('./motionPrefs')).motionPrefs.reduced,
}));
