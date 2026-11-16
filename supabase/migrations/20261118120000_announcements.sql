-- Tarefa 16: comunicados. Ver "Presença e comunicação" e "Notificações" em docs/arquitetura.md.
--
-- O texto fica em announcements (dono e admin leem tudo; o treinador lê só os enviados).
-- O notification_log ganha uma linha por (comunicado, responsável, canal), sem texto: é a trava
-- de "o mesmo comunicado não chega duas vezes ao mesmo responsável".
-- Escrita só pelas funções abaixo (security definer). O app não tem grant de escrita.

-- ===========================================================================
-- 1. Horário de envio (mesma regra do withinSendingHours/nextSendingTime em shared)
-- ===========================================================================

-- Entre 08:00 e 21:00 (por hora e minuto, inclusive) no fuso: agora. Antes das 08:00: hoje às
-- 08:00. Depois das 21:00: amanhã às 08:00. Os mesmos casos (packages/shared/test/fixtures/
-- sendingTimeCases.ts) são testados aqui e em shared.
create function public.announcement_send_at(p_timezone text, p_now timestamptz)
returns timestamptz
language sql
stable
set search_path = ''
as $$
  select case
    when pg_catalog.to_char(p_now at time zone p_timezone, 'HH24:MI') between '08:00' and '21:00'
      then p_now
    when pg_catalog.to_char(p_now at time zone p_timezone, 'HH24:MI') < '08:00'
      then ((p_now at time zone p_timezone)::date + time '08:00') at time zone p_timezone
    else (((p_now at time zone p_timezone)::date + 1) + time '08:00') at time zone p_timezone
  end;
$$;

revoke execute on function public.announcement_send_at(text, timestamptz) from public, anon;
grant execute on function public.announcement_send_at(text, timestamptz)
  to authenticated, service_role;

-- ===========================================================================
-- 2. Tabela
-- ===========================================================================

create table public.announcements (
  id uuid primary key default gen_random_uuid(),
  created_at timestamptz not null default now(),
  school_id uuid not null references public.schools on delete cascade,
  -- Chave do app contra toque duplo: o mesmo pedido não cria dois comunicados.
  request_id uuid not null,
  title text not null
    constraint announcements_title_text
      check (title ~ '^\S+( \S+)*$' and char_length(title) <= 80),
  body text not null
    constraint announcements_body_text
      check (
        char_length(body) between 1 and 1500
        and body !~ '^\s' and body !~ '\s$'
        and body !~ '[\x01-\x09\x0b-\x1f\x7f]'
      ),
  -- Vazio = escola toda. Turmas da mesma escola e ativas na criação (create_announcement).
  class_group_ids uuid[] not null default '{}'
    constraint announcements_class_groups_size check (pg_catalog.cardinality(class_group_ids) <= 50),
  created_by uuid default auth.uid() references auth.users on delete set null,
  -- Quando o aviso pode sair (announcement_send_at na criação).
  send_at timestamptz not null,
  status text not null default 'scheduled'
    constraint announcements_status_values check (status in ('scheduled', 'sent', 'cancelled')),
  -- Quando o envio foi reservado (claim_announcement).
  sent_at timestamptz,
  cancelled_at timestamptz,
  cancelled_by uuid references auth.users on delete set null,
  constraint announcements_request_once unique (school_id, request_id),
  constraint announcements_id_school_id_key unique (id, school_id),
  -- Cada estado com as datas dele (as colunas que podem ser nulas conferidas com is not null).
  constraint announcements_status_dates check (
    (status = 'scheduled' and sent_at is null and cancelled_at is null)
    or (status = 'sent' and sent_at is not null and cancelled_at is null)
    or (status = 'cancelled' and cancelled_at is not null and sent_at is null)
  )
);

create index announcements_school_recent_idx
  on public.announcements (school_id, send_at desc, id);
create index announcements_due_idx
  on public.announcements (send_at) where status = 'scheduled';

alter table public.announcements enable row level security;

-- Dono e admin leem todos; o treinador lê só os enviados (texto, turmas e datas).
create policy announcements_select on public.announcements
  for select to authenticated
  using (
    public.is_member(school_id, array['owner', 'admin'])
    or (status = 'sent' and public.is_member(school_id))
  );

grant select on public.announcements to authenticated;
grant select on public.announcements to service_role;

-- ===========================================================================
-- 3. notification_log ganha os comunicados
-- ===========================================================================

alter table public.notification_log
  alter column invoice_id drop not null,
  add column announcement_id uuid,
  drop constraint notification_log_kind_values,
  add constraint notification_log_kind_values check (kind in (
    'invoice_created', 'reminder_before', 'due_today',
    'overdue_1', 'overdue_7', 'overdue_15', 'paid', 'announcement'
  )),
  -- Cada linha é de uma cobrança ou de um comunicado, nunca dos dois.
  add constraint notification_log_subject check (
    (kind = 'announcement' and announcement_id is not null and invoice_id is null)
    or (kind <> 'announcement' and invoice_id is not null and announcement_id is null)
  ),
  add constraint notification_log_announcement_fkey foreign key (announcement_id, school_id)
    references public.announcements (id, school_id),
  -- A trava: um comunicado chega uma vez por responsável e canal, mesmo com vários filhos.
  add constraint notification_log_announcement_once unique (announcement_id, guardian_id, channel);

-- A trava da tarefa 14 (invoice_id, kind, channel) continua: linhas de comunicado têm
-- invoice_id nulo e não conflitam com ela.

-- O painel "quem não recebeu" (Financeiro) é só de cobrança: sem este filtro, um comunicado
-- recente viraria a "última rodada" do responsável e esconderia um lembrete que falhou.
-- Corpo idêntico ao da 20261117120000, com a linha `and l.invoice_id is not null`.
create or replace function public.notification_failures(p_school_id uuid)
returns jsonb
language plpgsql
stable
security invoker
set search_path = ''
as $$
declare
  v_result jsonb;
begin
  if auth.uid() is null then
    raise exception 'Entre de novo para continuar.' using errcode = '42501';
  end if;
  if not public.is_member(p_school_id, array['owner', 'admin']) then
    raise exception 'Só o dono ou um administrador pode ver as notificações.'
      using errcode = '42501';
  end if;

  with lg as materialized (
    select l.invoice_id, l.guardian_id, l.kind, l.channel, l.status, l.created_at
    from public.notification_log l
    where l.school_id = p_school_id
      and l.invoice_id is not null
  ),
  rounds as materialized (
    select lg.guardian_id, lg.invoice_id, lg.kind,
      pg_catalog.max(lg.created_at) as at,
      pg_catalog.bool_or(lg.status = 'sent') as reached,
      pg_catalog.bool_or(
        lg.status = 'queued' and lg.created_at > pg_catalog.now() - interval '15 minutes'
      ) as in_flight,
      pg_catalog.array_agg(distinct lg.channel order by lg.channel) as channels
    from lg
    group by lg.guardian_id, lg.invoice_id, lg.kind
  ),
  latest as materialized (
    select distinct on (r.guardian_id)
      r.guardian_id, r.invoice_id, r.kind, r.at, r.reached, r.in_flight, r.channels
    from rounds r
    order by r.guardian_id, r.at desc, r.invoice_id, r.kind
  ),
  failed as materialized (
    select latest.guardian_id, latest.invoice_id, latest.kind, latest.at, latest.channels
    from latest
    where not latest.reached and not latest.in_flight
  ),
  inv as materialized (
    select i.id, i.student_id, i.due_date, i.amount_cents, i.paid_amount_cents, i.status
    from public.invoices i
    where i.school_id = p_school_id
      and i.id = any (array(select failed.invoice_id from failed))
  ),
  st as materialized (
    select s.id, s.name
    from public.students s
    where s.school_id = p_school_id
      and s.id = any (array(select distinct inv.student_id from inv))
  ),
  gu as materialized (
    select g.id, g.name, g.phone
    from public.guardians g
    where g.school_id = p_school_id
      and g.id = any (array(select failed.guardian_id from failed))
  )
  select pg_catalog.jsonb_build_object(
    'items', coalesce(
      pg_catalog.jsonb_agg(
        pg_catalog.jsonb_build_object(
          'guardian_id', failed.guardian_id,
          'guardian_name', gu.name,
          'guardian_phone', gu.phone,
          'invoice_id', failed.invoice_id,
          'student_name', st.name,
          'kind', failed.kind,
          'channels', pg_catalog.to_jsonb(failed.channels),
          'at', failed.at,
          'due_date', inv.due_date,
          'amount_cents', coalesce(inv.paid_amount_cents, inv.amount_cents),
          'invoice_status', inv.status
        )
        order by failed.at desc, failed.guardian_id
      ),
      '[]'::jsonb
    )
  )
  into v_result
  from failed
  join inv on inv.id = failed.invoice_id
  left join st on st.id = inv.student_id
  left join gu on gu.id = failed.guardian_id
  where failed.kind = 'paid' or inv.status in ('pending', 'overdue');

  return v_result;
end;
$$;

-- ===========================================================================
-- 4. Quem recebe
-- ===========================================================================

-- Responsáveis dos alunos ativos: com matrícula aberta no dia (enrollment_covers) numa das
-- turmas, ou todos os alunos ativos da escola (lista vazia = escola toda, com ou sem turma).
-- Um responsável com dois filhos aparece uma vez, com as turmas escolhidas em que os filhos
-- estão (para o {turma} do aviso; vazio na escola toda).
-- Uso interno: só as funções definer abaixo (create_announcement, announcement_recipient_count,
-- claim_announcement) chamam, depois de conferir escola e papel. Sem execute para o app: o
-- treinador ou outra escola chamando direto recebem 42501. Uma leitura por tabela (materialized).
create function public.announcement_recipients(
  p_school_id uuid,
  p_class_group_ids uuid[],
  p_day date
)
returns table (guardian_id uuid, class_group_ids uuid[])
language sql
stable
security invoker
set search_path = ''
as $$
  with st as materialized (
    select s.id, s.guardian_id
    from public.students s
    where s.school_id = p_school_id and s.active
  ),
  en as materialized (
    select e.student_id, e.class_group_id
    from public.enrollments e
    where e.school_id = p_school_id
      and pg_catalog.cardinality(p_class_group_ids) > 0
      and e.class_group_id = any (p_class_group_ids)
      and public.enrollment_covers(e.start_date, e.end_date, p_day)
  )
  select st.guardian_id,
    coalesce(
      pg_catalog.array_agg(distinct en.class_group_id order by en.class_group_id)
        filter (where en.class_group_id is not null),
      '{}'
    )
  from st
  left join en on en.student_id = st.id
  where pg_catalog.cardinality(p_class_group_ids) = 0 or en.student_id is not null
  group by st.guardian_id;
$$;

revoke execute on function public.announcement_recipients(uuid, uuid[], date)
  from public, anon, authenticated;

-- Prévia na tela ("Vai para 23 responsáveis"). Só dono e admin, conferido antes de ler.
-- security definer para poder chamar announcement_recipients; devolve só a contagem.
create function public.announcement_recipient_count(p_school_id uuid, p_class_group_ids uuid[])
returns integer
language plpgsql
stable
security definer
set search_path = ''
as $$
begin
  if auth.uid() is null or not public.is_member(p_school_id, array['owner', 'admin']) then
    raise exception 'Só o dono ou um administrador pode enviar comunicados.'
      using errcode = '42501';
  end if;
  return (
    select pg_catalog.count(*)::integer
    from public.announcement_recipients(
      p_school_id, coalesce(p_class_group_ids, '{}'), public.school_today(p_school_id)
    )
  );
end;
$$;

revoke execute on function public.announcement_recipient_count(uuid, uuid[]) from public, anon;
grant execute on function public.announcement_recipient_count(uuid, uuid[]) to authenticated;

-- ===========================================================================
-- 5. Criar (dono e admin)
-- ===========================================================================

-- Grava o comunicado como 'scheduled', com send_at = agora (no horário) ou a próxima 08:00.
-- Quem manda é a API logo em seguida (no horário) ou o job send-announcements (agendado).
-- O mesmo request_id devolve o comunicado já criado (toque duplo), sem criar outro.
-- Nenhuma mensagem de erro leva o texto digitado.
create function public.create_announcement(
  p_school_id uuid,
  p_request_id uuid,
  p_title text,
  p_body text,
  p_class_group_ids uuid[]
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_ids uuid[];
  v_timezone text;
  v_today date;
  v_found integer;
  v_active integer;
  v_row public.announcements;
begin
  if auth.uid() is null then
    raise exception 'Entre de novo para continuar.' using errcode = '42501';
  end if;
  if p_school_id is null or not public.is_member(p_school_id, array['owner', 'admin']) then
    raise exception 'Só o dono ou um administrador pode enviar comunicados.'
      using errcode = '42501';
  end if;
  if p_request_id is null or p_title is null or p_body is null then
    raise exception 'Comunicado inválido.' using errcode = '22023', hint = 'announcement_invalid';
  end if;

  -- Toque duplo: o mesmo pedido já gravado volta como está.
  select * into v_row from public.announcements a
  where a.school_id = p_school_id and a.request_id = p_request_id;
  if v_row.id is not null then
    if v_row.created_by is distinct from auth.uid() then
      raise exception 'Comunicado inválido.' using errcode = '22023', hint = 'announcement_invalid';
    end if;
    return pg_catalog.jsonb_build_object(
      'id', v_row.id, 'status', v_row.status, 'send_at', v_row.send_at, 'duplicate', true
    );
  end if;

  select coalesce(pg_catalog.array_agg(distinct x), '{}') into v_ids
  from pg_catalog.unnest(coalesce(p_class_group_ids, '{}')) as x
  where x is not null;

  if pg_catalog.cardinality(v_ids) > 50 then
    raise exception 'Comunicado inválido.' using errcode = '22023', hint = 'announcement_invalid';
  end if;

  if pg_catalog.cardinality(v_ids) > 0 then
    select pg_catalog.count(*), pg_catalog.count(*) filter (where c.active)
      into v_found, v_active
    from public.class_groups c
    where c.school_id = p_school_id and c.id = any (v_ids);
    if v_found <> pg_catalog.cardinality(v_ids) then
      raise exception 'Turma não encontrada.' using errcode = 'P0002', hint = 'class_group_not_found';
    end if;
    if v_active <> v_found then
      raise exception 'Turma arquivada.' using errcode = 'P0001', hint = 'class_group_archived';
    end if;
  end if;

  select s.timezone into v_timezone from public.schools s where s.id = p_school_id;
  v_today := (pg_catalog.now() at time zone v_timezone)::date;

  if not exists (select 1 from public.announcement_recipients(p_school_id, v_ids, v_today)) then
    raise exception 'Sem destinatários.' using errcode = 'P0001', hint = 'announcement_no_recipients';
  end if;

  -- Texto inválido: os checks da tabela recusam (23514); a API traduz para announcement_invalid.
  insert into public.announcements (school_id, request_id, title, body, class_group_ids, send_at)
  values (
    p_school_id, p_request_id, p_title, p_body, v_ids,
    public.announcement_send_at(v_timezone, pg_catalog.now())
  )
  on conflict on constraint announcements_request_once do nothing
  returning * into v_row;

  if v_row.id is null then
    -- Dois pedidos iguais ao mesmo tempo: o segundo devolve o primeiro.
    select * into v_row from public.announcements a
    where a.school_id = p_school_id and a.request_id = p_request_id;
    return pg_catalog.jsonb_build_object(
      'id', v_row.id, 'status', v_row.status, 'send_at', v_row.send_at, 'duplicate', true
    );
  end if;

  return pg_catalog.jsonb_build_object(
    'id', v_row.id, 'status', v_row.status, 'send_at', v_row.send_at, 'duplicate', false
  );
end;
$$;

revoke execute on function public.create_announcement(uuid, uuid, text, text, uuid[])
  from public, anon;
grant execute on function public.create_announcement(uuid, uuid, text, text, uuid[])
  to authenticated;

-- ===========================================================================
-- 6. Cancelar o agendado (dono e admin)
-- ===========================================================================

-- Só enquanto 'scheduled'. Trava a linha (for update): um cancelamento e um envio ao mesmo
-- tempo esperam um pelo outro, e só um vale.
create function public.cancel_announcement(p_id uuid)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_school_id uuid;
  v_row public.announcements;
begin
  if auth.uid() is null then
    raise exception 'Entre de novo para continuar.' using errcode = '42501';
  end if;

  select a.school_id into v_school_id from public.announcements a where a.id = p_id;
  if v_school_id is null or not public.is_member(v_school_id) then
    raise exception 'Comunicado não encontrado.'
      using errcode = 'P0002', hint = 'announcement_not_found';
  end if;
  if not public.is_member(v_school_id, array['owner', 'admin']) then
    raise exception 'Só o dono ou um administrador pode cancelar comunicados.'
      using errcode = '42501';
  end if;

  select * into v_row from public.announcements a where a.id = p_id for update;
  if v_row.status <> 'scheduled' then
    raise exception 'Comunicado já enviado ou cancelado.'
      using errcode = 'P0001', hint = 'announcement_not_scheduled';
  end if;

  update public.announcements a
  set status = 'cancelled', cancelled_at = pg_catalog.now(), cancelled_by = auth.uid()
  where a.id = p_id
  returning * into v_row;

  return pg_catalog.jsonb_build_object('id', v_row.id, 'status', v_row.status);
end;
$$;

revoke execute on function public.cancel_announcement(uuid) from public, anon;
grant execute on function public.cancel_announcement(uuid) to authenticated;

-- ===========================================================================
-- 7. Reservar o envio (API com o token do dono/admin, ou o job com a service role)
-- ===========================================================================

-- Uma vez só por comunicado: trava a linha, confere 'scheduled' e send_at <= agora, calcula
-- quem recebe hoje (no fuso da escola), insere uma linha 'queued' por responsável e canal
-- (WhatsApp sempre, e-mail quando tem) com ON CONFLICT DO NOTHING na trava e marca 'sent'.
-- A segunda chamada (ou uma ao mesmo tempo, que espera a primeira) não reserva nada.
-- Devolve só ids, canal e turmas: nenhum nome, telefone ou texto.
create function public.claim_announcement(p_id uuid)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_system boolean := coalesce(auth.jwt() ->> 'role', '') = 'service_role';
  v_school_id uuid;
  v_row public.announcements;
  v_today date;
  v_claimed jsonb;
begin
  select a.school_id into v_school_id from public.announcements a where a.id = p_id;
  if not v_system then
    if auth.uid() is null then
      raise exception 'Entre de novo para continuar.' using errcode = '42501';
    end if;
    if v_school_id is null or not public.is_member(v_school_id) then
      raise exception 'Comunicado não encontrado.'
        using errcode = 'P0002', hint = 'announcement_not_found';
    end if;
    if not public.is_member(v_school_id, array['owner', 'admin']) then
      raise exception 'Só o dono ou um administrador pode enviar comunicados.'
        using errcode = '42501';
    end if;
  elsif v_school_id is null then
    raise exception 'Comunicado não encontrado.'
      using errcode = 'P0002', hint = 'announcement_not_found';
  end if;

  select * into v_row from public.announcements a where a.id = p_id for update;
  if v_row.status <> 'scheduled' then
    return pg_catalog.jsonb_build_object('status', v_row.status, 'claimed', '[]'::jsonb);
  end if;
  if v_row.send_at > pg_catalog.now() then
    raise exception 'Comunicado agendado.' using errcode = 'P0001', hint = 'announcement_not_due';
  end if;

  v_today := public.school_today(v_row.school_id);

  with rc as materialized (
    select r.guardian_id, r.class_group_ids
    from public.announcement_recipients(v_row.school_id, v_row.class_group_ids, v_today) r
  ),
  gu as materialized (
    select g.id, g.email is not null as has_email
    from public.guardians g
    where g.school_id = v_row.school_id
      and g.id = any (array(select rc.guardian_id from rc))
  ),
  ins as (
    insert into public.notification_log (school_id, announcement_id, guardian_id, kind, channel)
    select v_row.school_id, v_row.id, gu.id, 'announcement', ch.channel
    from gu
    cross join (values ('whatsapp'), ('email')) as ch(channel)
    where ch.channel = 'whatsapp' or gu.has_email
    order by gu.id, ch.channel
    on conflict on constraint notification_log_announcement_once do nothing
    returning id, guardian_id, channel
  )
  select coalesce(
    pg_catalog.jsonb_agg(
      pg_catalog.jsonb_build_object(
        'id', ins.id,
        'guardian_id', ins.guardian_id,
        'channel', ins.channel,
        'class_group_ids', pg_catalog.to_jsonb(rc.class_group_ids)
      )
      order by ins.guardian_id, ins.channel
    ),
    '[]'::jsonb
  )
  into v_claimed
  from ins
  join rc on rc.guardian_id = ins.guardian_id;

  update public.announcements a
  set status = 'sent', sent_at = pg_catalog.now()
  where a.id = v_row.id;

  return pg_catalog.jsonb_build_object('status', 'sent', 'claimed', v_claimed);
end;
$$;

revoke execute on function public.claim_announcement(uuid) from public, anon;
grant execute on function public.claim_announcement(uuid) to authenticated, service_role;

-- Resultado de um envio de comunicado: só sai de 'queued', uma vez. Mesma regra de acesso
-- da reserva. Devolve false se a linha não existe, não é de comunicado ou já tinha resultado.
create function public.finish_announcement_delivery(p_id uuid, p_status text)
returns boolean
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_system boolean := coalesce(auth.jwt() ->> 'role', '') = 'service_role';
  v_school_id uuid;
  v_count integer;
begin
  if p_status is null or p_status not in ('sent', 'failed') then
    raise exception 'Resultado de envio inválido.'
      using errcode = '22023', hint = 'notification_status_invalid';
  end if;

  select l.school_id into v_school_id
  from public.notification_log l
  where l.id = p_id and l.kind = 'announcement';
  if v_school_id is null then
    return false;
  end if;
  if not v_system and (
    auth.uid() is null or not public.is_member(v_school_id, array['owner', 'admin'])
  ) then
    raise exception 'Só o dono ou um administrador pode enviar comunicados.'
      using errcode = '42501';
  end if;

  update public.notification_log l
  set status = p_status, updated_at = pg_catalog.now()
  where l.id = p_id and l.kind = 'announcement' and l.status = 'queued';

  get diagnostics v_count = row_count;
  return v_count = 1;
end;
$$;

revoke execute on function public.finish_announcement_delivery(uuid, text) from public, anon;
grant execute on function public.finish_announcement_delivery(uuid, text)
  to authenticated, service_role;

-- ===========================================================================
-- 8. Entregas de um comunicado (dono e admin)
-- ===========================================================================

-- Totais por responsável e quem não recebeu (nenhum canal 'sent': todos 'failed' ou 'queued'
-- há mais de 15 minutos), com nome e telefone para o "Mandar pelo WhatsApp". O treinador
-- recebe 42501. security invoker, uma leitura por tabela, um jsonb só.
create function public.announcement_deliveries(p_id uuid)
returns jsonb
language plpgsql
stable
security invoker
set search_path = ''
as $$
declare
  v_school_id uuid;
  v_result jsonb;
begin
  if auth.uid() is null then
    raise exception 'Entre de novo para continuar.' using errcode = '42501';
  end if;
  select a.school_id into v_school_id from public.announcements a where a.id = p_id;
  if v_school_id is null then
    raise exception 'Comunicado não encontrado.'
      using errcode = 'P0002', hint = 'announcement_not_found';
  end if;
  if not public.is_member(v_school_id, array['owner', 'admin']) then
    raise exception 'Só o dono ou um administrador pode ver os envios.' using errcode = '42501';
  end if;

  with lg as materialized (
    select l.guardian_id, l.status, l.created_at
    from public.notification_log l
    where l.school_id = v_school_id and l.announcement_id = p_id
  ),
  per as materialized (
    select lg.guardian_id,
      pg_catalog.bool_or(lg.status = 'sent') as reached,
      pg_catalog.bool_or(
        lg.status = 'queued' and lg.created_at > pg_catalog.now() - interval '15 minutes'
      ) as in_flight
    from lg
    group by lg.guardian_id
  ),
  gu as materialized (
    select g.id, g.name, g.phone
    from public.guardians g
    where g.school_id = v_school_id
      and g.id = any (array(
        select per.guardian_id from per where not per.reached and not per.in_flight
      ))
  )
  select pg_catalog.jsonb_build_object(
    'total', (select pg_catalog.count(*) from per),
    'reached', (select pg_catalog.count(*) from per where per.reached),
    'in_flight', (select pg_catalog.count(*) from per where not per.reached and per.in_flight),
    'not_received', coalesce(
      (select pg_catalog.jsonb_agg(
         pg_catalog.jsonb_build_object('guardian_id', gu.id, 'name', gu.name, 'phone', gu.phone)
         order by gu.name, gu.id)
       from gu),
      '[]'::jsonb
    )
  ) into v_result;

  return v_result;
end;
$$;

revoke execute on function public.announcement_deliveries(uuid) from public, anon;
grant execute on function public.announcement_deliveries(uuid) to authenticated;
