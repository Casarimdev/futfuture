import { defineConfig } from 'vitest/config';

// Testes contra o projeto Supabase de dev (rede): um arquivo por vez, em ordem.
export default defineConfig({
  test: {
    include: ['**/*.test.ts'],
    fileParallelism: false,
    testTimeout: 30_000,
    hookTimeout: 60_000,
  },
});
