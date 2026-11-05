-- Tarefa 23: corrige a migração 20261105210000_attendance_history.
-- greatest() é uma construção do SQL, não uma função do pg_catalog (como na
-- 20261104190000_students_fix_greatest): escrito como pg_catalog.greatest, o attendance_history
-- dava erro 42883 sempre que algum aluno tinha presença. Só essa linha muda.
-- create or replace mantém os grants e revokes da função.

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
        or r.rn <= greatest(cut.absent_rn, cut.other_rn)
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
