import AsyncStorage from '@react-native-async-storage/async-storage';
import * as aesjs from 'aes-js';
import { getRandomBytes } from 'expo-crypto';
import * as SecureStore from 'expo-secure-store';

/**
 * Armazenamento da sessão no celular (padrão "LargeSecureStore" da documentação do Supabase).
 * A sessão passa do limite de ~2 KB do SecureStore, então:
 * - a chave AES (256 bits) fica no SecureStore (Keychain/Keystore);
 * - a sessão criptografada (AES-CTR) fica no AsyncStorage.
 *
 * Cada gravação gera uma chave nova: chave e contador do CTR nunca se repetem.
 * Na web não é usado (lá o supabase-js usa o localStorage).
 */
const KEY_BYTES = 32;

function encrypt(value: string): { key: Uint8Array; cipherHex: string } {
  const key = getRandomBytes(KEY_BYTES);
  const cipher = new aesjs.ModeOfOperation.ctr(key, new aesjs.Counter(1));
  const bytes = cipher.encrypt(aesjs.utils.utf8.toBytes(value));
  return { key, cipherHex: aesjs.utils.hex.fromBytes(bytes) };
}

function decrypt(keyHex: string, cipherHex: string): string {
  const cipher = new aesjs.ModeOfOperation.ctr(
    aesjs.utils.hex.toBytes(keyHex),
    new aesjs.Counter(1),
  );
  return aesjs.utils.utf8.fromBytes(cipher.decrypt(aesjs.utils.hex.toBytes(cipherHex)));
}

export const largeSecureStore = {
  async getItem(name: string): Promise<string | null> {
    const cipherHex = await AsyncStorage.getItem(name);
    if (cipherHex === null) return null;
    const keyHex = await SecureStore.getItemAsync(name);
    if (keyHex === null) return null;
    return decrypt(keyHex, cipherHex);
  },

  async setItem(name: string, value: string): Promise<void> {
    const { key, cipherHex } = encrypt(value);
    await SecureStore.setItemAsync(name, aesjs.utils.hex.fromBytes(key));
    await AsyncStorage.setItem(name, cipherHex);
  },

  async removeItem(name: string): Promise<void> {
    await AsyncStorage.removeItem(name);
    await SecureStore.deleteItemAsync(name);
  },
};
