-- Tarefa 23: leitura das presenças para a sequência de presença e os "sumidos dos treinos".
-- Ver "Presença e comunicação" em docs/arquitetura.md.
--
-- As regras (o que soma, o que zera, quem está sumido) ficam em packages/shared
-- (attendanceStreak.ts). Estas funções só filtram o necessário para que cada conta saia exata, e
-- devolvem um jsonb só: uma leitura direta pelo PostgREST seria cortada em max_rows (1000 linhas).
--
-- Devolvem só ids, datas, o horário da turma e o status. Nada de nome, CPF, nascimento ou
-- responsável: o coach também lê. security invoker: o RLS do usuário vale aqui dentro.
-- Nenhuma mensagem de erro daqui leva valor enviado pelo usuário; o app traduz pelo hint.
--
-- Ordem das presenças de um aluno: dia, horário de início da turma, id da turma (o aluno pode
-- estar em duas turmas no mesmo dia; a sequência é da criança, não da turma).

-- ---------------------------------------------------------------------------
-- Modo lista (chamada e início)
-- ---------------------------------------------------------------------------

-- p_student_ids nulo: alunos ativos com matrícula aberta na escola (início). Com ids (até 200):
-- os alunos da lista da chamada, ativos ou não (o inativado hoje continua na chamada de ontem).
-- p_before_class_group_id e p_before_date (os dois ou nenhum): só as presenças antes desse treino
-- na ordem acima, para o número "de antes da chamada" que está aberta.
--
-- Devolve [{student_id, history, recent}], um por aluno, em ordem de id:
-- - history: [{date, class_group_id, start_time, status}] em ordem, a partir do mais antigo entre
--   a última falta comum e o último registro que não é falta comum (os dois inclusive). Se o aluno
--   nunca teve falta comum, ou só teve faltas comuns, vem tudo. Com isso a sequência atual (desde
--   a última falta) e as faltas seguidas do fim (desde a última presença ou justificada) saem
--   exatas, sem trazer o histórico inteiro.
-- - recent: [{class_group_id, sessions: [{date, status}]}] para cada turma com matrícula aberta do
--   aluno: as 2 últimas chamadas feitas da turma (treino com alguma presença salva), da mais antiga
--   para a mais nova, com o status do aluno em cada uma (null se ele não estava na chamada). Vazio
--   com p_before_*.
create function public.attendance_history(
  p_school_id uuid,
  p_student_ids uuid[] default null,
  p_before_class_group_id uuid default null,
  p_before_date date default null
)
returns jsonb
language plpgsql
stable
security invoker
set search_path = ''
as $$
declare
  v_before_start time;
begin
  if not public.is_member(p_school_id) then
    raise exception 'Não encontramos a escola.'
      using errcode = '42501', hint = 'school_not_found';
  end if;
  if (p_student_ids is not null and pg_catalog.cardinality(p_student_ids) > 200)
    or ((p_before_class_group_id is null) <> (p_before_date is null))
  then
    raise exception 'O pedido veio num formato que não reconhecemos.'
      using errcode = '22023', hint = 'attendance_invalid';
  end if;
  if p_before_class_group_id is not null then
    select c.start_time into v_before_start
    from public.class_groups c
    where c.id = p_before_class_group_id and c.school_id = p_school_id;
    if v_before_start is null then
      raise exception 'Não encontramos essa turma.'
        using errcode = 'P0002', hint = 'class_group_not_found';
    end if;
  end if;

  return (
    with chosen as (
      select st.id
      from public.students st
      where st.school_id = p_school_id
        and case
          when p_student_ids is null then
            st.active and exists (
              select 1
              from public.enrollments e
              where e.student_id = st.id and e.school_id = st.school_id and e.end_date is null
            )
          else st.id = any (p_student_ids)
        end
    ),
    ranked as (
      select
        a.student_id,
        se.date,
        se.class_group_id,
        c.start_time,
        a.status,
        -- 1 = a presença mais recente do aluno.
        pg_catalog.row_number() over (
          partition by a.student_id
          order by se.date desc, c.start_time desc, se.class_group_id desc
        ) as rn
      from public.attendance a
      join chosen ch on ch.id = a.student_id
      join public.sessions se on se.id = a.session_id and se.school_id = a.school_id
      join public.class_groups c on c.id = se.class_group_id and c.school_id = se.school_id
      where a.school_id = p_school_id
        and (
          p_before_date is null
          or (se.date, c.start_time, se.class_group_id)
            < (p_before_date, v_before_start, p_before_class_group_id)
        )
    ),
    cut as (
      select
        r.student_id,
        pg_catalog.min(r.rn) filter (where r.status = 'absent') as absent_rn,
        pg_catalog.min(r.rn) filter (where r.status <> 'absent') as other_rn
      from ranked r
      group by r.student_id
    ),
    history as (
      select
        r.student_id,
        pg_catalog.jsonb_agg(
          pg_catalog.jsonb_build_object(
            'date', r.date,
            'class_group_id', r.class_group_id,
            'start_time', r.start_time,
            'status', r.status
          )
          order by r.date, r.start_time, r.class_group_id
        ) as entries
      from ranked r
      join cut on cut.student_id = r.student_id
      where cut.absent_rn is null
        or cut.other_rn is null
        or r.rn <= pg_catalog.greatest(cut.absent_rn, cut.other_rn)
      group by r.student_id
    ),
    open_enrollments as (
      select distinct e.student_id, e.class_group_id
      from public.enrollments e
      join chosen ch on ch.id = e.student_id
      where e.school_id = p_school_id and e.end_date is null and p_before_date is null
    ),
    -- As 2 últimas chamadas feitas de cada turma: treino com alguma presença salva (treino
    -- cancelado nunca tem).
    class_sessions as (
      select s.id, s.class_group_id, s.date, s.rn
      from (
        select
          se.id,
          se.class_group_id,
          se.date,
          pg_catalog.row_number() over (partition by se.class_group_id order by se.date desc) as rn
        from public.sessions se
        where se.school_id = p_school_id
          and se.class_group_id in (select oe.class_group_id from open_enrollments oe)
          and exists (select 1 from public.attendance a where a.session_id = se.id)
      ) s
      where s.rn <= 2
    ),
    recent as (
      select
        oe.student_id,
        pg_catalog.jsonb_agg(
          pg_catalog.jsonb_build_object(
            'class_group_id', oe.class_group_id,
            'sessions', coalesce(
              (
                select pg_catalog.jsonb_agg(
                  pg_catalog.jsonb_build_object('date', cs.date, 'status', a.status)
                  order by cs.date
                )
                from class_sessions cs
                left join public.attendance a
                  on a.session_id = cs.id and a.student_id = oe.student_id
                where cs.class_group_id = oe.class_group_id
              ),
              '[]'::jsonb
            )
          )
          order by oe.class_group_id
        ) as classes
      from open_enrollments oe
      group by oe.student_id
    )
    select coalesce(
      pg_catalog.jsonb_agg(
        pg_catalog.jsonb_build_object(
          'student_id', ch.id,
          'history', coalesce(h.entries, '[]'::jsonb),
          'recent', coalesce(rc.classes, '[]'::jsonb)
        )
        order by ch.id
      ),
      '[]'::jsonb
    )
    from chosen ch
    left join history h on h.student_id = ch.id
    left join recent rc on rc.student_id = ch.id
  );
end;
$$;

revoke execute on function public.attendance_history(uuid, uuid[], uuid, date) from public, anon;
grant execute on function public.attendance_history(uuid, uuid[], uuid, date) to authenticated;

-- ---------------------------------------------------------------------------
-- Modo aluno (tela do aluno)
-- ---------------------------------------------------------------------------

-- O histórico inteiro de um aluno, para a maior sequência:
-- [{date, class_group_id, start_time, status}] na ordem acima.
create function public.student_attendance_history(p_student_id uuid)
returns jsonb
language plpgsql
stable
security invoker
set search_path = ''
as $$
declare
  v_school_id uuid;
begin
  select st.school_id into v_school_id from public.students st where st.id = p_student_id;
  if v_school_id is null then
    raise exception 'Não encontramos esse aluno.'
      using errcode = 'P0002', hint = 'student_not_found';
  end if;

  return (
    select coalesce(
      pg_catalog.jsonb_agg(
        pg_catalog.jsonb_build_object(
          'date', se.date,
          'class_group_id', se.class_group_id,
          'start_time', c.start_time,
          'status', a.status
        )
        order by se.date, c.start_time, se.class_group_id
      ),
      '[]'::jsonb
    )
    from public.attendance a
    join public.sessions se on se.id = a.session_id and se.school_id = a.school_id
    join public.class_groups c on c.id = se.class_group_id and c.school_id = se.school_id
    where a.student_id = p_student_id and a.school_id = v_school_id
  );
end;
$$;

revoke execute on function public.student_attendance_history(uuid) from public, anon;
grant execute on function public.student_attendance_history(uuid) to authenticated;
