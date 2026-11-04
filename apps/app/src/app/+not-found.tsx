import { Redirect } from 'expo-router';

// Endereço que não existe, ou tela que a pessoa não pode ver agora (ex.: /inicio sem login):
// volta para a porta de entrada, que decide o destino.
export default function NotFoundRoute() {
  return <Redirect href="/" />;
}
