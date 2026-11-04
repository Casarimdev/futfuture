import { Text } from '../components';

/** Mensagem do formulário inteiro (erro do servidor, aviso), abaixo dos campos. */
export function FormMessage({ message, tone }: { message: string | null; tone: 'error' | 'info' }) {
  if (!message) return null;
  return (
    <Text
      color={tone === 'error' ? 'danger' : 'ink'}
      accessibilityRole={tone === 'error' ? 'alert' : undefined}
      accessibilityLiveRegion="polite"
    >
      {message}
    </Text>
  );
}
