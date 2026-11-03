import { StyleSheet, Text, View } from 'react-native';

// Tela provisória. Cores, fontes e tamanhos chegam com o tema (tarefa 3).
export default function HomeScreen() {
  return (
    <View style={styles.container}>
      <Text accessibilityRole="header">FUTFuture</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
});
