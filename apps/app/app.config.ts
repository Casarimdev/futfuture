// Roda no Node (o Expo lê na hora de subir o app), não no celular.
/// <reference types="node" />
import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { parseEnv } from 'node:util';
import type { ConfigContext, ExpoConfig } from 'expo/config';

// O Expo só lê o .env da pasta apps/app; o nosso fica na raiz do monorepo.
// Daqui só passam as variáveis EXPO_PUBLIC_ (nunca a SUPABASE_SECRET_KEY), via `extra.publicEnv`,
// que o app lê em src/lib/env.ts. No build da nuvem (EAS) o arquivo não existe e as variáveis
// vêm do ambiente. (Este arquivo não pode importar outros .ts: o Expo só transpila ele.)

/** Prefixo das variáveis que podem ir para o app. */
export const PUBLIC_ENV_PREFIX = 'EXPO_PUBLIC_';

/** Filtra só as variáveis `EXPO_PUBLIC_` com valor. As fontes da direita têm prioridade. */
export function pickPublicEnv(
  ...sources: Record<string, string | undefined>[]
): Record<string, string> {
  const result: Record<string, string> = {};
  for (const source of sources) {
    for (const [key, value] of Object.entries(source)) {
      if (key.startsWith(PUBLIC_ENV_PREFIX) && value) {
        result[key] = value;
      }
    }
  }
  return result;
}

/** Lê um arquivo .env, se existir. */
export function readEnvFile(path: string): Record<string, string | undefined> {
  return existsSync(path) ? parseEnv(readFileSync(path, 'utf8')) : {};
}

const rootEnvPath = join(__dirname, '..', '..', '.env');

export default ({ config }: ConfigContext): ExpoConfig => ({
  ...config,
  name: config.name ?? 'FUTFuture',
  slug: config.slug ?? 'futfuture',
  extra: {
    ...config.extra,
    publicEnv: pickPublicEnv(readEnvFile(rootEnvPath), process.env),
  },
});
