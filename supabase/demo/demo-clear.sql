-- Tarefa 28: desfaz o supabase/demo/demo-seed.sql. SÓ NO PROJETO DE DEV.
-- Passo a passo em supabase/demo/README.md.
--
-- Desfaz só o que está no registro demo_seed.log, que o seed gravou:
-- - apaga as chamadas dos treinos gerados e os treinos gerados (inclusive uma presença que
--   alguém tenha mudado ou salvo depois num desses treinos: ela não existe sem o treino);
-- - nos treinos que já existiam sem chamada e que o seed preencheu (session_attendance), apaga
--   só as chamadas (também as salvas depois neles) e deixa o treino como estava;
-- - devolve students.created_at e enrollments.start_date ao valor de antes do seed;
-- - apaga o schema demo_seed.
-- Treinos, chamadas, alunos e matrículas que o seed não criou nem mudou ficam como estão.
--
-- Não precisa de id da escola nem de desligar gatilho: não há gatilho de delete em sessions e
-- attendance, o de students só olha a coluna active, e o de enrollments aceita a data de volta.
-- Tudo num bloco do só (uma transação): se der erro, nada muda e o registro continua lá.

do $clear$
declare
  v_attendance int;
  v_sessions int;
  v_emptied int;
  v_students int;
  v_enrollments int;
begin
  if not exists (select 1 from pg_catalog.pg_namespace n where n.nspname = 'demo_seed') then
    raise exception 'Não há nada para desfazer: o demo-seed.sql não rodou neste projeto, ou o demo-clear.sql já rodou.';
  end if;

  delete from public.attendance a
  using demo_seed.log l
  where l.kind in ('session', 'session_attendance') and a.session_id = l.row_id;
  get diagnostics v_attendance = row_count;

  -- Treinos session_attendance não são apagados: só perdem as chamadas, acima.
  select count(*) into v_emptied from demo_seed.log l where l.kind = 'session_attendance';

  delete from public.sessions s
  using demo_seed.log l
  where l.kind = 'session' and s.id = l.row_id;
  get diagnostics v_sessions = row_count;

  update public.students s
  set created_at = l.old_created_at
  from demo_seed.log l
  where l.kind = 'student' and s.id = l.row_id;
  get diagnostics v_students = row_count;

  update public.enrollments e
  set start_date = l.old_start_date
  from demo_seed.log l
  where l.kind = 'enrollment' and e.id = l.row_id;
  get diagnostics v_enrollments = row_count;

  drop schema demo_seed cascade;

  drop table if exists pg_temp.demo_clear_result;
  create temp table demo_clear_result (ord int, item text, value text);
  insert into demo_clear_result (ord, item, value) values
    (1, 'Chamadas apagadas', v_attendance::text),
    (2, 'Treinos apagados', v_sessions::text),
    (3, 'Treinos que já existiam, de volta sem chamada', v_emptied::text),
    (4, 'Alunos com a data de cadastro de volta', v_students::text),
    (5, 'Matrículas com a data de início de volta', v_enrollments::text);

  raise notice 'Demonstração desfeita: % chamadas e % treinos apagados, % alunos e % matrículas com a data de volta.',
    v_attendance, v_sessions, v_students, v_enrollments;
end;
$clear$;

select item as "O que", value as "Resultado" from pg_temp.demo_clear_result order by ord;
