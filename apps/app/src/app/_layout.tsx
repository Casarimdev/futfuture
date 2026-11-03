import { useFonts } from 'expo-font';
import { Stack } from 'expo-router';
import { ThemeProvider } from '../theme';
import { fontAssets } from '../theme/fontAssets';

export default function RootLayout() {
  const [fontsLoaded, fontError] = useFonts(fontAssets);

  // Espera as fontes para não piscar a fonte do sistema. Se falharem, segue com a do sistema.
  if (!fontsLoaded && !fontError) {
    return null;
  }

  return (
    <ThemeProvider>
      <Stack screenOptions={{ headerShown: false }} />
    </ThemeProvider>
  );
}
