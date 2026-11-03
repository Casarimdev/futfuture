import { buildApp } from './app';

const port = Number(process.env.API_PORT ?? 3333);
const app = buildApp({ logger: true });

try {
  await app.listen({ port, host: '0.0.0.0' });
} catch (error) {
  app.log.error(error);
  process.exit(1);
}
