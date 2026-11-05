import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { after, describe, it } from 'node:test';
import { checkMigrations, EXCEPTIONS, findViolations } from './check-migrations.mjs';

const dir = mkdtempSync(join(tmpdir(), 'check-migrations-'));
after(() => rmSync(dir, { recursive: true, force: true }));

describe('check-migrations', () => {
  it('falha com pg_catalog.greatest, least, coalesce e nullif no código', () => {
    const sql = [
      'create function f() returns int language plpgsql as $$',
      'begin',
      '  return pg_catalog.greatest(1, 2);',
      '  perform PG_CATALOG . least(1, 2), pg_catalog.coalesce(null, 1), pg_catalog.nullif(1, 1);',
      'end;',
      '$$;',
    ].join('\n');
    assert.deepEqual(findViolations(sql), [
      { line: 3, text: 'pg_catalog.greatest(' },
      { line: 4, text: 'PG_CATALOG.least(' },
      { line: 4, text: 'pg_catalog.coalesce(' },
      { line: 4, text: 'pg_catalog.nullif(' },
    ]);

    writeFileSync(join(dir, '20990101000000_ruim.sql'), sql);
    const errors = checkMigrations(dir);
    assert.equal(errors.length, 4);
    assert.match(errors[0], /20990101000000_ruim\.sql:3: pg_catalog\.greatest\(/);
  });

  it('passa sem prefixo, em comentário, em texto e com outras funções do pg_catalog', () => {
    const sql = [
      '-- pg_catalog.greatest(a, b) dava erro; use greatest(a, b).',
      '/* pg_catalog.coalesce(x, y)',
      '   pg_catalog.least(x, y) */',
      "select greatest(1, 2), coalesce(null, 1), 'pg_catalog.nullif(1, 1) não é código',",
      "  'it''s pg_catalog.least(1)', pg_catalog.now(), pg_catalog.jsonb_agg(1),",
      '  pg_catalog.greatest_x(1); -- outra função com nome parecido',
    ].join('\n');
    assert.deepEqual(findViolations(sql), []);
  });

  it('as migrações do repositório passam, com as exceções já corrigidas', () => {
    assert.deepEqual(checkMigrations(join('supabase', 'migrations')), []);
    assert.equal(EXCEPTIONS.size, 2);
    // Cada exceção tem mesmo o erro (senão sai da lista) e a migração que a corrigiu existe.
    for (const [name, note] of EXCEPTIONS) {
      const sql = readFileSync(join('supabase', 'migrations', name), 'utf8');
      assert.ok(findViolations(sql).length > 0, name);
      const fix = note.replace('corrigida por ', '');
      assert.doesNotThrow(() => readFileSync(join('supabase', 'migrations', fix)), fix);
    }
  });

  it('na linha de comando, sai com erro na pasta ruim e sem erro na do repositório', () => {
    const cliDir = mkdtempSync(join(dir, 'cli-'));
    writeFileSync(join(cliDir, '20990101000000_ruim.sql'), 'select pg_catalog.greatest(1, 2);');
    const bad = spawnSync(process.execPath, ['scripts/check-migrations.mjs', cliDir], {
      encoding: 'utf8',
    });
    assert.equal(bad.status, 1);
    assert.match(bad.stderr, /20990101000000_ruim\.sql:1: pg_catalog\.greatest\(/);
    const good = spawnSync(process.execPath, ['scripts/check-migrations.mjs'], {
      encoding: 'utf8',
    });
    assert.equal(good.status, 0);
  });
});
