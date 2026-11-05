-- Tarefa 15: treinos e chamada.
-- Ver "Presença e comunicação" e "Isolamento por escola (RLS)" em docs/arquitetura.md.
--
-- O treino (sessions) de uma turma num dia nasce na hora em que alguém abre a chamada, salva ou
-- cancela, pelas funções abaixo: não há job na Fase 1. A agenda sai de class_groups.weekdays.
--
-- Regras garantidas por gatilho, valem para qualquer caminho de escrita (funções ou PostgREST):
-- - treino só de turma ativa, num dia de treino dela, de 7 dias atrás a 30 dias à frente
--   (no fuso da escola); treino não cancelado só até hoje;
-- - treino cancelado nunca tem chamada: cancelar com chamada é recusado e salvar chamada em
--   treino cancelado também;
-- - chamada só de 7 dias atrás até hoje, só de aluno matriculado na turma naquele dia
--   (enrollment_covers; inativar o aluno encerra as matrículas hoje, então ele sai da chamada
--   de hoje em diante e continua na dos dias em que estava matriculado);
-- - marked_by e marked_at são sempre de quem salvou, agora.
--
-- Todo membro (owner, admin e coach) faz chamada e cancela treino. Ninguém apaga.
-- Nenhuma mensagem de erro daqui leva valor enviado pelo usuário; o app traduz pelo hint.

-- ---------------------------------------------------------------------------
-- Matriculado naquele dia
-- ---------------------------------------------------------------------------

-- A única definição da regra, usada no gatilho de attendance e na lista da chamada.
-- Quem trocou de turma hoje tem end_date = hoje na turma antiga: aparece só na nova.
create function public.enrollment_covers(p_start_date date, p_end_date date, p_day date)
returns boolean
language sql
immutable
parallel safe
set search_path = ''
as $$
  select p_start_date <= p_day and (p_end_date is null or p_end_date > p_day);
$$;

revoke execute on function public.enrollment_covers(date, date, date) from public, anon;
grant execute on function public.enrollment_covers(date, date, date) to authenticated, service_role;

-- ---------------------------------------------------------------------------
-- Tabelas
-- ---------------------------------------------------------------------------

-- FKs compostas (id, school_id): treino, turma e aluno sempre da mesma escola, mesmo para quem
-- conhece o uuid de outra escola (o check de FK não passa pelo RLS). on delete padrão
-- (no action): checado no fim do comando, então o cascade de schools apaga tudo.
create table public.sessions (
  id uuid primary key default gen_random_uuid(),
  created_at timestamptz not null default now(),
  school_id uuid not null references public.schools on delete cascade,
  class_group_id uuid not null,
  -- Dia do treino no calendário da escola.
  date date not null,
  cancelled boolean not null default false,
  -- Obrigatório no treino cancelado (chuva, feriado); nulo no que não está cancelado.
  cancel_reason text,
  constraint sessions_class_group_id_date_key unique (class_group_id, date),
  constraint sessions_id_school_id_key unique (id, school_id),
  constraint sessions_class_group_fkey foreign key (class_group_id, school_id)
    references public.class_groups (id, school_id),
  constraint sessions_cancel_reason check (
    (cancelled and cancel_reason is not null and btrim(cancel_reason) <> ''
      and char_length(cancel_reason) <= 200)
    or (not cancelled and cancel_reason is null)
  )
);

create table public.attendance (
  id uuid primary key default gen_random_uuid(),
  created_at timestamptz not null default now(),
  school_id uuid not null references public.schools on delete cascade,
  session_id uuid not null,
  student_id uuid not null,
  status text not null check (status in ('present', 'absent', 'excused')),
  -- Quem salvou por último e quando. O gatilho preenche; ninguém escolhe.
  marked_by uuid references auth.users on delete set null,
  marked_at timestamptz not null default now(),
  -- Salvar de novo substitui, aluno por aluno: a chave do envio é treino (turma + dia) + aluno.
  constraint attendance_session_id_student_id_key unique (session_id, student_id),
  constraint attendance_session_fkey foreign key (session_id, school_id)
    references public.sessions (id, school_id),
  constraint attendance_student_fkey foreign key (student_id, school_id)
    references public.students (id, school_id)
);

create index sessions_school_id_date_idx on public.sessions (school_id, date);
create index attendance_school_id_idx on public.attendance (school_id);
-- A sequência de presença (tarefa 23) lê por aluno.
create index attendance_student_id_idx on public.attendance (student_id);

-- ---------------------------------------------------------------------------
-- Gatilhos
-- ---------------------------------------------------------------------------

-- Todos security invoker: o RLS de quem fez a alteração continua valendo dentro deles.

create function public.sessions_check()
returns trigger
language plpgsql
security invoker
set search_path = ''
as $$
declare
  v_today date := public.school_today(new.school_id);
  v_active boolean;
  v_weekdays smallint[];
begin
  if tg_op = 'INSERT' then
    -- Sem "for share": o coach não passa na política de update de class_groups e não
    -- enxergaria a linha. Sem linha (outra escola ou id que não existe): segue, e a FK
    -- composta recusa.
    select c.active, c.weekdays into v_active, v_weekdays
    from public.class_groups c
    where c.id = new.class_group_id and c.school_id = new.school_id;

    if v_active is false then
      raise exception 'Esta turma está arquivada.'
        using errcode = 'P0001', hint = 'class_group_archived';
    end if;
    if v_weekdays is not null and not (extract(dow from new.date)::smallint = any (v_weekdays)) then
      raise exception 'Este dia não é dia de treino da turma.'
        using errcode = 'P0001', hint = 'not_training_day';
    end if;
    if new.date > v_today + 30 then
      raise exception 'Só dá para cancelar treinos dos próximos 30 dias.'
        using errcode = 'P0001', hint = 'session_too_far';
    end if;
    -- Chamada de dia futuro, não. Cancelar dia futuro (feriado na semana que vem), sim.
    if not new.cancelled and new.date > v_today then
      raise exception 'Este treino ainda não aconteceu.'
        using errcode = 'P0001', hint = 'session_in_future';
    end if;
  end if;

  if new.date < v_today - 7 then
    raise exception 'Só dá para mexer nos treinos dos últimos 7 dias.'
      using errcode = 'P0001', hint = 'session_too_old';
  end if;

  -- Cancelar: o treino não pode ter chamada. Um salvamento de chamada em andamento segura a
  -- linha do treino ("for share" no gatilho de attendance): este update espera ele terminar e
  -- a conferência abaixo, que lê depois da espera, enxerga a chamada.
  if tg_op = 'UPDATE' and new.cancelled and not old.cancelled then
    if exists (select 1 from public.attendance a where a.session_id = new.id) then
      raise exception 'Este treino já tem chamada e não pode ser cancelado.'
        using errcode = 'P0001', hint = 'session_has_attendance';
    end if;
  end if;

  return new;
end;
$$;

revoke execute on function public.sessions_check() from public, anon, authenticated;

create trigger sessions_check
  before insert or update on public.sessions
  for each row execute function public.sessions_check();

create function public.attendance_check()
returns trigger
language plpgsql
security invoker
set search_path = ''
as $$
declare
  v_class_group_id uuid;
  v_date date;
  v_cancelled boolean;
  v_today date;
begin
  new.marked_by := auth.uid();
  new.marked_at := pg_catalog.now();

  -- "for share" faz um cancelamento em andamento terminar antes (e então lê cancelled = true),
  -- e faz um cancelamento que chegar depois esperar esta chamada (e então recusar).
  -- Sem linha (outra escola ou id que não existe): segue, e a FK composta recusa.
  select s.class_group_id, s.date, s.cancelled into v_class_group_id, v_date, v_cancelled
  from public.sessions s
  where s.id = new.session_id and s.school_id = new.school_id
  for share;
  if v_class_group_id is null then
    return new;
  end if;

  if v_cancelled then
    raise exception 'Este treino foi cancelado e não tem chamada.'
      using errcode = 'P0001', hint = 'session_cancelled';
  end if;

  v_today := public.school_today(new.school_id);
  if v_date > v_today then
    raise exception 'Este treino ainda não aconteceu.'
      using errcode = 'P0001', hint = 'session_in_future';
  end if;
  if v_date < v_today - 7 then
    raise exception 'Só dá para mexer nos treinos dos últimos 7 dias.'
      using errcode = 'P0001', hint = 'session_too_old';
  end if;

  if not exists (
    select 1
    from public.enrollments e
    where e.student_id = new.student_id
      and e.class_group_id = v_class_group_id
      and e.school_id = new.school_id
      and public.enrollment_covers(e.start_date, e.end_date, v_date)
  ) then
    raise exception 'Este aluno não estava na turma neste dia.'
      using errcode = 'P0001', hint = 'student_not_enrolled';
  end if;

  return new;
end;
$$;

revoke execute on function public.attendance_check() from public, anon, authenticated;

create trigger attendance_check
  before insert or update on public.attendance
  for each row execute function public.attendance_check();

-- ---------------------------------------------------------------------------
-- RLS
-- ---------------------------------------------------------------------------

alter table public.sessions enable row level security;
alter table public.attendance enable row level security;

-- Todo membro lê, abre, cancela e faz chamada (na Fase 1 o coach vê todas as turmas).
create policy sessions_select on public.sessions
  for select to authenticated
  using (public.is_member(school_id));

create policy sessions_insert on public.sessions
  for insert to authenticated
  with check (public.is_member(school_id));

create policy sessions_update on public.sessions
  for update to authenticated
  using (public.is_member(school_id))
  with check (public.is_member(school_id));

create policy attendance_select on public.attendance
  for select to authenticated
  using (public.is_member(school_id));

create policy attendance_insert on public.attendance
  for insert to authenticated
  with check (public.is_member(school_id));

create policy attendance_update on public.attendance
  for update to authenticated
  using (public.is_member(school_id))
  with check (public.is_member(school_id));

-- Sem política nem grant de delete. Grants por coluna: ninguém escolhe id, created_at,
-- marked_by nem marked_at, nem muda a escola, a turma ou o dia de um treino, nem o treino ou o
-- aluno de uma presença.
grant select on public.sessions to authenticated;
grant insert (school_id, class_group_id, date, cancelled, cancel_reason)
  on public.sessions to authenticated;
grant update (cancelled, cancel_reason) on public.sessions to authenticated;
grant select, insert, update, delete on public.sessions to service_role;

grant select on public.attendance to authenticated;
grant insert (school_id, session_id, student_id, status) on public.attendance to authenticated;
grant update (status) on public.attendance to authenticated;
grant select, insert, update, delete on public.attendance to service_role;

-- ---------------------------------------------------------------------------
-- Funções chamadas pelo app (security invoker: o RLS do usuário vale aqui dentro)
-- ---------------------------------------------------------------------------

-- Escola da turma, se o usuário a enxerga.
create function public.class_group_school(p_class_group_id uuid)
returns uuid
language plpgsql
stable
security invoker
set search_path = ''
as $$
declare
  v_school_id uuid;
begin
  select c.school_id into v_school_id from public.class_groups c where c.id = p_class_group_id;
  if v_school_id is null then
    raise exception 'Não encontramos essa turma.'
      using errcode = 'P0002', hint = 'class_group_not_found';
  end if;
  return v_school_id;
end;
$$;

revoke execute on function public.class_group_school(uuid) from public, anon;
grant execute on function public.class_group_school(uuid) to authenticated;

-- Abre (ou devolve) o treino da turma no dia. As regras de dia ficam no gatilho, que roda
-- também quando o treino já existe (o "before insert" vem antes do "on conflict").
create function public.open_session(p_class_group_id uuid, p_date date)
returns public.sessions
language plpgsql
security invoker
set search_path = ''
as $$
declare
  v_school_id uuid := public.class_group_school(p_class_group_id);
  v_session public.sessions;
begin
  if p_date is null then
    raise exception 'A chamada veio num formato que não reconhecemos.'
      using errcode = '22023', hint = 'attendance_invalid';
  end if;

  insert into public.sessions (school_id, class_group_id, date)
  values (v_school_id, p_class_group_id, p_date)
  on conflict (class_group_id, date) do nothing;

  select * into strict v_session
  from public.sessions s
  where s.class_group_id = p_class_group_id and s.date = p_date;
  return v_session;
end;
$$;

revoke execute on function public.open_session(uuid, date) from public, anon;
grant execute on function public.open_session(uuid, date) to authenticated;

-- Lista da chamada: alunos matriculados na turma naquele dia, com o status salvo (nulo se
-- ainda não houve chamada). Sem filtro de students.active: o aluno inativado hoje continua na
-- chamada de ontem (já feita ou não) e dá para corrigir a presença dele.
-- Só id e nome: nada de CPF, nascimento ou responsável.
create function public.attendance_roster(p_class_group_id uuid, p_date date)
returns table (student_id uuid, name text, status text)
language sql
stable
security invoker
set search_path = ''
as $$
  select st.id, st.name, a.status
  from public.students st
  left join public.sessions se
    on se.class_group_id = p_class_group_id and se.date = p_date
  left join public.attendance a
    on a.session_id = se.id and a.student_id = st.id
  where exists (
    select 1
    from public.enrollments e
    where e.student_id = st.id
      and e.school_id = st.school_id
      and e.class_group_id = p_class_group_id
      and public.enrollment_covers(e.start_date, e.end_date, p_date)
  )
  order by st.name, st.id;
$$;

revoke execute on function public.attendance_roster(uuid, date) from public, anon;
grant execute on function public.attendance_roster(uuid, date) to authenticated;

-- Salva a chamada. p_entries: array de {student_id, status}, de 1 a 200, sem aluno repetido.
-- Abre o treino se ainda não existe. Treino cancelado, fora da janela, turma arquivada ou dia
-- que não é de treino recusam tudo (erro com hint). Cada aluno grava num ponto de salvamento
-- próprio: um aluno recusado (ex.: saiu da turma) não desfaz os outros.
-- Salvar de novo substitui, aluno por aluno; vale o último salvamento que chega.
-- Devolve {session_id, results: [{student_id, status: saved|error, code?}]}.
create function public.save_attendance(p_class_group_id uuid, p_date date, p_entries jsonb)
returns jsonb
language plpgsql
security invoker
set search_path = ''
as $$
declare
  v_session public.sessions;
  v_item jsonb;
  v_student_id uuid;
  v_state text;
  v_hint text;
  v_code text;
  v_results jsonb := '[]';
begin
  -- Formato do pedido. Nenhuma mensagem leva o conteúdo. Em dois passos: o segundo só roda
  -- com um array (jsonb_array_length e jsonb_array_elements dão erro em outra coisa).
  if pg_catalog.jsonb_typeof(p_entries) is distinct from 'array' then
    raise exception 'A chamada veio num formato que não reconhecemos.'
      using errcode = '22023', hint = 'attendance_invalid';
  end if;
  if pg_catalog.jsonb_array_length(p_entries) not between 1 and 200
    or exists (
      select 1
      from pg_catalog.jsonb_array_elements(p_entries) as r(item)
      where pg_catalog.jsonb_typeof(r.item) <> 'object'
        or (select pg_catalog.array_agg(k order by k) from pg_catalog.jsonb_object_keys(r.item) as k)
          is distinct from array['status', 'student_id']
        or pg_catalog.jsonb_typeof(r.item -> 'student_id') is distinct from 'string'
        or (r.item ->> 'student_id')
          !~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$'
        or pg_catalog.jsonb_typeof(r.item -> 'status') is distinct from 'string'
        or (r.item ->> 'status') not in ('present', 'absent', 'excused')
    )
    or (
      select pg_catalog.count(distinct r.item ->> 'student_id')
      from pg_catalog.jsonb_array_elements(p_entries) as r(item)
    ) <> pg_catalog.jsonb_array_length(p_entries)
  then
    raise exception 'A chamada veio num formato que não reconhecemos.'
      using errcode = '22023', hint = 'attendance_invalid';
  end if;

  v_session := public.open_session(p_class_group_id, p_date);
  if v_session.cancelled then
    raise exception 'Este treino foi cancelado e não tem chamada.'
      using errcode = 'P0001', hint = 'session_cancelled';
  end if;

  for v_item in select r.item from pg_catalog.jsonb_array_elements(p_entries) as r(item) loop
    v_student_id := (v_item ->> 'student_id')::uuid;
    v_code := null;

    -- Bloco com exception = ponto de salvamento: o que este aluno gravou se desfaz só nele.
    begin
      insert into public.attendance (school_id, session_id, student_id, status)
      values (v_session.school_id, v_session.id, v_student_id, v_item ->> 'status')
      on conflict (session_id, student_id) do update set status = excluded.status;
    exception
      when others then
        -- Só o SQLSTATE e o hint (códigos fixos das nossas funções). message e detail não
        -- são lidos.
        get stacked diagnostics v_state = returned_sqlstate, v_hint = pg_exception_hint;
        v_code := case
          when v_hint ~ '^[a-z_]{1,40}$' then v_hint
          when v_state = '23503' then 'student_not_found'
          when v_state = '42501' then 'permission_denied'
          when v_state in ('23502', '23514', '22P02') then 'invalid_data'
          else 'unknown'
        end;
    end;

    v_results := v_results || pg_catalog.jsonb_build_array(
      pg_catalog.jsonb_strip_nulls(
        pg_catalog.jsonb_build_object(
          'student_id', v_student_id,
          'status', case when v_code is null then 'saved' else 'error' end,
          'code', v_code
        )
      )
    );
  end loop;

  return pg_catalog.jsonb_build_object('session_id', v_session.id, 'results', v_results);
end;
$$;

revoke execute on function public.save_attendance(uuid, date, jsonb) from public, anon;
grant execute on function public.save_attendance(uuid, date, jsonb) to authenticated;

-- Cancela o treino (criando, se ainda não existe), inclusive de um dia futuro.
-- Treino com chamada é recusado pelo gatilho (session_has_attendance).
create function public.cancel_session(p_class_group_id uuid, p_date date, p_reason text)
returns public.sessions
language plpgsql
security invoker
set search_path = ''
as $$
declare
  v_school_id uuid := public.class_group_school(p_class_group_id);
  v_reason text := pg_catalog.btrim(p_reason);
  v_session public.sessions;
begin
  if p_date is null then
    raise exception 'O cancelamento veio num formato que não reconhecemos.'
      using errcode = '22023', hint = 'attendance_invalid';
  end if;
  if v_reason is null or v_reason = '' or pg_catalog.char_length(v_reason) > 200 then
    raise exception 'Escreva o motivo do cancelamento, com até 200 letras.'
      using errcode = '22023', hint = 'cancel_reason_invalid';
  end if;

  insert into public.sessions (school_id, class_group_id, date, cancelled, cancel_reason)
  values (v_school_id, p_class_group_id, p_date, true, v_reason)
  on conflict (class_group_id, date)
    do update set cancelled = true, cancel_reason = excluded.cancel_reason
  returning * into v_session;
  return v_session;
end;
$$;

revoke execute on function public.cancel_session(uuid, date, text) from public, anon;
grant execute on function public.cancel_session(uuid, date, text) to authenticated;

-- Descancela. Treino cancelado nunca tem chamada, então sempre dá enquanto estiver na janela.
create function public.uncancel_session(p_class_group_id uuid, p_date date)
returns public.sessions
language plpgsql
security invoker
set search_path = ''
as $$
declare
  v_session public.sessions;
begin
  perform public.class_group_school(p_class_group_id);

  update public.sessions s
  set cancelled = false, cancel_reason = null
  where s.class_group_id = p_class_group_id and s.date = p_date and s.cancelled
  returning * into v_session;
  if v_session.id is null then
    raise exception 'Este treino não está cancelado.'
      using errcode = 'P0001', hint = 'session_not_cancelled';
  end if;
  return v_session;
end;
$$;

revoke execute on function public.uncancel_session(uuid, date) from public, anon;
grant execute on function public.uncancel_session(uuid, date) to authenticated;
