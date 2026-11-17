-- Tarefa 17, bloco 3: presença do mês e comunicados na página do responsável.

-- Presença do mês (no fuso da escola) de cada filho ativo do responsável do link: só as
-- chamadas feitas (data, nome da turma e situação), do dia 1 até hoje. Treino sem chamada ou
-- cancelado não aparece. Só o primeiro nome do aluno.
-- null quando o link não vale. Só a service role executa (a rota da página, na API).
create function public.guardian_page_attendance(p_token text)
returns jsonb
language plpgsql
stable
set search_path = ''
as $$
declare
  v_guardian_id uuid;
  v_school_id uuid;
  v_today date;
  v_month date;
begin
  select r.guardian_id, r.school_id into v_guardian_id, v_school_id
  from public.guardian_link_resolve(p_token) r;

  if v_guardian_id is null then
    return null;
  end if;

  select pg_catalog.timezone(s.timezone, pg_catalog.now())::date into v_today
  from public.schools s
  where s.id = v_school_id;
  v_month := pg_catalog.date_trunc('month', v_today)::date;

  return (
    with kids as materialized (
      select st.id, st.name, pg_catalog.substring(st.name, '\S+') as first_name
      from public.students st
      where st.guardian_id = v_guardian_id and st.school_id = v_school_id and st.active
    ),
    marks as materialized (
      select a.student_id, a.status, se.date, cg.id as class_group_id, cg.name as class_name,
             cg.start_time
      from public.attendance a
      join public.sessions se on se.id = a.session_id and se.school_id = v_school_id
      join public.class_groups cg on cg.id = se.class_group_id and cg.school_id = v_school_id
      where a.school_id = v_school_id
        and a.student_id in (select kids.id from kids)
        and se.date between v_month and v_today
        and not se.cancelled
    )
    select pg_catalog.jsonb_build_object(
      'month', v_month,
      'today', v_today,
      'children', coalesce((
        select pg_catalog.jsonb_agg(
          pg_catalog.jsonb_build_object(
            'id', k.id,
            'firstName', k.first_name,
            'entries', coalesce((
              select pg_catalog.jsonb_agg(
                pg_catalog.jsonb_build_object(
                  'date', m.date,
                  'classGroupName', m.class_name,
                  'status', m.status
                )
                order by m.date, m.start_time, m.class_group_id
              )
              from marks m
              where m.student_id = k.id
            ), '[]'::jsonb)
          )
          order by k.name, k.id
        )
        from kids k
      ), '[]'::jsonb)
    )
  );
end;
$$;

revoke execute on function public.guardian_page_attendance(text) from public, anon, authenticated;
grant execute on function public.guardian_page_attendance(text) to service_role;

-- Comunicados que chegaram ao responsável do link: os enviados para ele (as linhas dele no
-- notification_log, com qualquer resultado: quem não recebeu a mensagem também vê na página),
-- os 20 mais recentes, com título, texto, data de envio e os nomes das turmas escolhidas
-- (vazio = escola toda). Nunca comunicado de turma em que ele não tem filho, nem de outra
-- escola: a lista vem das linhas do próprio responsável.
-- null quando o link não vale. Só a service role executa.
create function public.guardian_page_announcements(p_token text)
returns jsonb
language plpgsql
stable
set search_path = ''
as $$
declare
  v_guardian_id uuid;
  v_school_id uuid;
begin
  select r.guardian_id, r.school_id into v_guardian_id, v_school_id
  from public.guardian_link_resolve(p_token) r;

  if v_guardian_id is null then
    return null;
  end if;

  return (
    with mine as materialized (
      select distinct nl.announcement_id
      from public.notification_log nl
      where nl.guardian_id = v_guardian_id
        and nl.school_id = v_school_id
        and nl.kind = 'announcement'
        and nl.announcement_id is not null
    ),
    recent as materialized (
      select a.id, a.title, a.body, a.class_group_ids, a.sent_at
      from public.announcements a
      where a.school_id = v_school_id
        and a.status = 'sent'
        and a.id in (select mine.announcement_id from mine)
      order by a.sent_at desc, a.id
      limit 20
    )
    select pg_catalog.jsonb_build_object(
      'items', coalesce((
        select pg_catalog.jsonb_agg(
          pg_catalog.jsonb_build_object(
            'id', r.id,
            'title', r.title,
            'body', r.body,
            'sentAt', r.sent_at,
            'classGroupNames', coalesce((
              select pg_catalog.jsonb_agg(cg.name order by cg.name)
              from public.class_groups cg
              where cg.school_id = v_school_id and cg.id = any(r.class_group_ids)
            ), '[]'::jsonb)
          )
          order by r.sent_at desc, r.id
        )
        from recent r
      ), '[]'::jsonb)
    )
  );
end;
$$;

revoke execute on function public.guardian_page_announcements(text) from public, anon, authenticated;
grant execute on function public.guardian_page_announcements(text) to service_role;
