import { buildApp } from './app';
import { readApiHost } from './env';

const port = Number(process.env.API_PORT ?? 3333);
const app = buildApp({ logger: true });

try {
  await app.listen({ port, host: readApiHost() });
} catch (error) {
  app.log.error(error);
  process.exit(1);
}
