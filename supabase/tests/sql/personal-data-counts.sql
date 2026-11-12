-- Conferência da tarefa 24 (só leitura): alunos com cada dado pessoal preenchido, antes e depois
-- da migração 20261108120000, que leva birth_date, document e notes de students para
-- student_personal_data. Rode no SQL Editor do projeto de dev:
--
--   1. Com o seed carregado (pnpm supabase db push --remote --include-seed, ainda sem a
--      migração da tarefa 24), rode a consulta "ANTES" e anote os números.
--   2. pnpm db:migrate.
--   3. Rode a consulta "DEPOIS". Os números têm que ser os mesmos, linha a linha.
--
-- Só contagens: nenhum valor pessoal aparece no resultado. A própria migração também confere
-- (e desiste sem apagar as colunas) se os números não baterem.

-- ANTES (falha com "column does not exist" depois da migração: é o esperado)
select
  s.school_id,
  pg_catalog.count(*) as students,
  pg_catalog.count(*) filter (where s.birth_date is not null) as with_birth_date,
  pg_catalog.count(*) filter (where s.document is not null) as with_document,
  pg_catalog.count(*) filter (where s.notes is not null) as with_notes
from public.students s
group by s.school_id
order by s.school_id;

-- DEPOIS (falha com "relation does not exist" antes da migração: é o esperado)
select
  s.school_id,
  pg_catalog.count(*) as students,
  pg_catalog.count(*) filter (where p.birth_date is not null) as with_birth_date,
  pg_catalog.count(*) filter (where p.document is not null) as with_document,
  pg_catalog.count(*) filter (where p.notes is not null) as with_notes
from public.students s
left join public.student_personal_data p on p.student_id = s.id
group by s.school_id
order by s.school_id;
