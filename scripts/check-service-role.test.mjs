import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { checkServiceRole, findViolations, repositoryFiles } from './check-service-role.mjs';

describe('check-service-role', () => {
  it('falha com a chave, createAdminClient, supabaseAdmin, o admin dos testes e sb_secret_ fora do lugar', () => {
    const source = [
      'const key = process.env.SUPABASE_SECRET_KEY;',
      "import { createAdminClient } from '../system/supabaseAdmin';",
      "import { admin } from '../../supabase/tests/helpers';",
      "const literal = 'sb_secret_abc123';",
    ].join('\n');
    assert.deepEqual(findViolations('apps/api/src/routes/x.ts', source), [
      { line: 1, what: 'SUPABASE_SECRET_KEY' },
      { line: 2, what: 'createAdminClient' },
      { line: 2, what: 'o módulo supabaseAdmin' },
      { line: 3, what: 'o cliente admin dos testes (supabase/tests/helpers)' },
      { line: 4, what: 'uma chave sb_secret_ no código' },
    ]);
    assert.deepEqual(findViolations('apps/app/src/x.tsx', "process.env['SUPABASE_SECRET_KEY']"), [
      { line: 1, what: 'SUPABASE_SECRET_KEY' },
    ]);
  });

  it('pode em apps/api/src/system/ e em supabase/tests/', () => {
    const source = 'createAdminClient(process.env.SUPABASE_SECRET_KEY)';
    assert.deepEqual(findViolations('apps/api/src/system/jobs/run.ts', source), []);
    assert.deepEqual(findViolations('supabase/tests/helpers.ts', source), []);
    // "system" em outro lugar não vale.
    assert.equal(findViolations('apps/app/src/system/x.ts', source).length, 2);
  });

  it('comentário não conta, texto entre aspas conta', () => {
    const source = [
      '// Não lê a SUPABASE_SECRET_KEY.',
      '/* nem o createAdminClient */',
      "const url = 'http://exemplo.test//x'; const k = 'SUPABASE_SECRET_KEY';",
    ].join('\n');
    assert.deepEqual(findViolations('apps/api/src/env.ts', source), [
      { line: 3, what: 'SUPABASE_SECRET_KEY' },
    ]);
  });

  it('no .env.example só o nome sem valor; com valor falha', () => {
    assert.deepEqual(
      findViolations('.env.example', '# secret (sb_secret_...)\nSUPABASE_SECRET_KEY=\n'),
      [],
    );
    assert.deepEqual(findViolations('.env.example', 'SUPABASE_SECRET_KEY=sb_secret_x1\n'), [
      { line: 1, what: 'SUPABASE_SECRET_KEY' },
      { line: 1, what: 'uma chave sb_secret_ no código' },
    ]);
    assert.equal(
      findViolations('.github/workflows/ci.yml', 'env:\n  SUPABASE_SECRET_KEY: x\n').length,
      1,
    );
  });

  it('o repositório de hoje passa', () => {
    assert.deepEqual(checkServiceRole(repositoryFiles()), []);
  });
});
