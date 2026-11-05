import type { FastifyError, FastifyInstance } from 'fastify';

/**
 * Erros não tratados: o log leva só o código e o status, nunca a mensagem. A mensagem do Fastify
 * ou do Node pode repetir parte do corpo (ex.: JSON inválido mostra o trecho), e o corpo da
 * importação tem nomes e telefones.
 */
export function registerErrorHandler(app: FastifyInstance) {
  app.setErrorHandler((error: FastifyError, request, reply) => {
    const statusCode =
      error.statusCode && error.statusCode >= 400 && error.statusCode < 600
        ? error.statusCode
        : 500;
    request.log.error({ code: error.code ?? null, statusCode }, 'request_failed');
    const code =
      statusCode === 413 ? 'body_too_large' : statusCode < 500 ? 'invalid_request' : 'unknown';
    return reply.code(statusCode).send({ error: code });
  });
}
