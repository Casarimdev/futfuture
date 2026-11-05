/**
 * "Reduzir movimento" nos testes. Ligado por padrão (test/setup.ts): animações de verdade em
 * loop deixam timers abertos e avisos de act. Teste de movimento desliga com
 * `motionPrefs.reduced = false` (e volta no afterEach).
 */
export const motionPrefs = { reduced: true };
