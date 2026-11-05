-- Tarefa 23: attendance_history e student_attendance_history com tempo linear.
--
-- Nas versões das migrações 20261105210000 e 20261105220000, o tempo crescia ao quadrado com o
-- número de presenças (medido no projeto de dev: 250 presenças de um aluno, 1,5 s; 1001, mais de
-- 8 s e o statement_timeout cancelava). Com RLS, cada linha lida passa pelo is_member, e ao juntar
-- as tabelas o planejador pode escolher repetir a varredura de uma delas para cada linha da outra
-- (com estatísticas desatualizadas, ele acha que as tabelas são pequenas).
--
-- Agora cada tabela é lida uma vez só, num CTE materialized, filtrada pela escola e por listas de
-- ids já conhecidas (array(select ...) de outro CTE, calculado uma vez). As junções acontecem só
-- entre os CTEs, já fora do RLS. Mesmo resultado e mesmo formato; create or replace mantém os
-- grants e revokes. Ver o comentário das funções na migração 20261105210000.

create or replace function public.attendance_history(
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
    with
    -- Leituras das tabelas: uma vez cada, sem juntar com outra tabela.
    open_rows as materialized (
      select e.student_id, e.class_group_id
      from public.enrollments e
      where e.school_id = p_school_id and e.end_date is null
    ),
    chosen as materialized (
      select st.id
      from public.students st
      where st.school_id = p_school_id
        and case
          when p_student_ids is null then
            st.active and st.id = any (array(select o.student_id from open_rows o))
          else st.id = any (p_student_ids)
        end
    ),
    att as materialized (
      select a.session_id, a.student_id, a.status
      from public.attendance a
      where a.school_id = p_school_id
        and a.student_id = any (array(select ch.id from chosen ch))
    ),
    ses as materialized (
      select se.id, se.date, se.class_group_id
      from public.sessions se
      where se.school_id = p_school_id
        and se.id = any (array(select distinct t.session_id from att t))
    ),
    grp as materialized (
      select c.id, c.start_time
      from public.class_groups c
      where c.school_id = p_school_id
    ),
    -- history: daqui em diante só CTEs.
    ranked as (
      select
        t.student_id,
        s.date,
        s.class_group_id,
        g.start_time,
        t.status,
        -- 1 = a presença mais recente do aluno.
        pg_catalog.row_number() over (
          partition by t.student_id
          order by s.date desc, g.start_time desc, s.class_group_id desc
        ) as rn
      from att t
      join ses s on s.id = t.session_id
      join grp g on g.id = s.class_group_id
      where p_before_date is null
        or (s.date, g.start_time, s.class_group_id)
          < (p_before_date, v_before_start, p_before_class_group_id)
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
        or r.rn <= greatest(cut.absent_rn, cut.other_rn)
      group by r.student_id
    ),
    -- recent: as 2 últimas chamadas feitas de cada turma aberta (vazio com p_before_*).
    open_enrollments as materialized (
      select distinct o.student_id, o.class_group_id
      from open_rows o
      join chosen ch on ch.id = o.student_id
      where p_before_date is null
    ),
    class_sessions as materialized (
      select se.id, se.class_group_id, se.date
      from public.sessions se
      where se.school_id = p_school_id
        and se.class_group_id = any (array(select distinct oe.class_group_id from open_enrollments oe))
    ),
    -- Treino com alguma presença salva = chamada feita (treino cancelado nunca tem).
    taken as materialized (
      select distinct a.session_id
      from public.attendance a
      where a.school_id = p_school_id
        and a.session_id = any (array(select cs.id from class_sessions cs))
    ),
    last_two as materialized (
      select x.id, x.class_group_id, x.date
      from (
        select
          cs.id,
          cs.class_group_id,
          cs.date,
          pg_catalog.row_number() over (partition by cs.class_group_id order by cs.date desc) as rn
        from class_sessions cs
        join taken tk on tk.session_id = cs.id
      ) x
      where x.rn <= 2
    ),
    last_two_att as materialized (
      select a.session_id, a.student_id, a.status
      from public.attendance a
      where a.school_id = p_school_id
        and a.session_id = any (array(select l.id from last_two l))
        and a.student_id = any (array(select ch.id from chosen ch))
    ),
    recent_by_class as (
      select
        oe.student_id,
        oe.class_group_id,
        coalesce(
          pg_catalog.jsonb_agg(
            pg_catalog.jsonb_build_object('date', l.date, 'status', la.status)
            order by l.date
          ) filter (where l.id is not null),
          '[]'::jsonb
        ) as sessions
      from open_enrollments oe
      left join last_two l on l.class_group_id = oe.class_group_id
      left join last_two_att la on la.session_id = l.id and la.student_id = oe.student_id
      group by oe.student_id, oe.class_group_id
    ),
    recent as (
      select
        rb.student_id,
        pg_catalog.jsonb_agg(
          pg_catalog.jsonb_build_object('class_group_id', rb.class_group_id, 'sessions', rb.sessions)
          order by rb.class_group_id
        ) as classes
      from recent_by_class rb
      group by rb.student_id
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

create or replace function public.student_attendance_history(p_student_id uuid)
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
    with
    att as materialized (
      select a.session_id, a.status
      from public.attendance a
      where a.school_id = v_school_id and a.student_id = p_student_id
    ),
    ses as materialized (
      select se.id, se.date, se.class_group_id
      from public.sessions se
      where se.school_id = v_school_id
        and se.id = any (array(select t.session_id from att t))
    ),
    grp as materialized (
      select c.id, c.start_time
      from public.class_groups c
      where c.school_id = v_school_id
    )
    select coalesce(
      pg_catalog.jsonb_agg(
        pg_catalog.jsonb_build_object(
          'date', s.date,
          'class_group_id', s.class_group_id,
          'start_time', g.start_time,
          'status', t.status
        )
        order by s.date, g.start_time, s.class_group_id
      ),
      '[]'::jsonb
    )
    from att t
    join ses s on s.id = t.session_id
    join grp g on g.id = s.class_group_id
  );
end;
$$;
