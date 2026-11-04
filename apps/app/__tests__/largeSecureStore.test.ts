import { randomBytes as mockRandomBytes } from 'node:crypto';
import AsyncStorage from '@react-native-async-storage/async-storage';
import * as SecureStore from 'expo-secure-store';
import { largeSecureStore } from '../src/lib/largeSecureStore';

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

// Bytes aleatórios de verdade (o módulo nativo não existe no Jest).
jest.mock('expo-crypto', () => ({
  getRandomBytes: (size: number) => new Uint8Array(mockRandomBytes(size)),
}));

const NAME = 'sb-projeto-auth-token';
const SESSION = JSON.stringify({
  access_token: 'token-de-teste',
  user: { email: 'dono@escolinha.test' },
});

beforeEach(async () => {
  await largeSecureStore.removeItem(NAME);
});

describe('largeSecureStore', () => {
  it('devolve o valor gravado', async () => {
    await largeSecureStore.setItem(NAME, SESSION);

    expect(await largeSecureStore.getItem(NAME)).toBe(SESSION);
  });

  it('não grava a sessão legível no AsyncStorage e guarda a chave no SecureStore', async () => {
    await largeSecureStore.setItem(NAME, SESSION);

    const stored = await AsyncStorage.getItem(NAME);
    expect(stored).not.toBeNull();
    expect(stored).not.toContain('token-de-teste');
    expect(stored).not.toContain('dono@escolinha.test');
    // Chave AES de 256 bits, em hexadecimal.
    expect(await SecureStore.getItemAsync(NAME)).toMatch(/^[0-9a-f]{64}$/);
  });

  it('gravar o mesmo valor duas vezes gera textos e chaves diferentes', async () => {
    await largeSecureStore.setItem(NAME, SESSION);
    const firstCipher = await AsyncStorage.getItem(NAME);
    const firstKey = await SecureStore.getItemAsync(NAME);

    await largeSecureStore.setItem(NAME, SESSION);
    const secondCipher = await AsyncStorage.getItem(NAME);
    const secondKey = await SecureStore.getItemAsync(NAME);

    expect(secondCipher).not.toBe(firstCipher);
    expect(secondKey).not.toBe(firstKey);
    expect(await largeSecureStore.getItem(NAME)).toBe(SESSION);
  });

  it('removeItem apaga dos dois lugares', async () => {
    await largeSecureStore.setItem(NAME, SESSION);
    await largeSecureStore.removeItem(NAME);

    expect(await AsyncStorage.getItem(NAME)).toBeNull();
    expect(await SecureStore.getItemAsync(NAME)).toBeNull();
    expect(await largeSecureStore.getItem(NAME)).toBeNull();
  });

  it('devolve null para um item que não existe', async () => {
    expect(await largeSecureStore.getItem('nao-existe')).toBeNull();
  });

  it('devolve null se a chave sumiu do SecureStore', async () => {
    await largeSecureStore.setItem(NAME, SESSION);
    await SecureStore.deleteItemAsync(NAME);

    expect(await largeSecureStore.getItem(NAME)).toBeNull();
  });
});
