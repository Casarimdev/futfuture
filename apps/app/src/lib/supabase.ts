import { createClient, processLock } from '@supabase/supabase-js';
import { AppState, Platform } from 'react-native';
import { largeSecureStore } from './largeSecureStore';
import { readPublicEnv } from './env';

const env = readPublicEnv();
const native = Platform.OS !== 'web';

/** Cliente do Supabase do app: sempre com a sessão (token) do usuário logado. */
export const supabase = createClient(
  env.EXPO_PUBLIC_SUPABASE_URL,
  env.EXPO_PUBLIC_SUPABASE_PUBLISHABLE_KEY,
  {
    auth: {
      // No celular, a sessão fica criptografada; na web, o padrão (localStorage).
      ...(native ? { storage: largeSecureStore } : null),
      autoRefreshToken: true,
      persistSession: true,
      detectSessionInUrl: false,
      lock: processLock,
    },
  },
);

// No celular, só renova o token com o app aberto (recomendação do Supabase para React Native).
if (native) {
  AppState.addEventListener('change', (state) => {
    if (state === 'active') {
      supabase.auth.startAutoRefresh();
    } else {
      supabase.auth.stopAutoRefresh();
    }
  });
}
