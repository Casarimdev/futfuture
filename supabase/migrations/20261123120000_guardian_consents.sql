-- Tarefa 17, bloco 5: consentimento do responsável.
--   * Aceite dos termos de uso e da política de privacidade, e consentimento separado para
--     receber mensagens da escola pelo WhatsApp, os dois em `consents`, com data e versão.
--   * A página do responsável só mostra cobranças, presença e comunicados depois do aceite dos
--     termos na versão atual (a regra fica no banco: guardian_link_resolve passa a exigir).
--   * WhatsApp automático (lembretes e comunicados) só com consentimento. Sem ele, a linha fica
--     gravada como 'skipped' (não sai): o dono vê "ainda não autorizaram" nos painéis e manda
--     pelo wa.me dele; o comunicado continua aparecendo na página do responsável. O e-mail
--     segue como hoje (decisão do Lucas, que também passa pela revisão do advogado).
--
-- TEXTOS EM RASCUNHO: as versões abaixo são de rascunho, para revisão de advogado (os textos
-- ficam em packages/shared/src/guardianTerms.ts, com as mesmas versões). Texto novo = versão
-- nova = migração nova; quem aceitou a versão antiga aceita de novo no próximo acesso.

-- ===========================================================================
-- 1. Versões dos textos (as mesmas do shared; um teste confere)
-- ===========================================================================

create function public.guardian_terms_version()
returns text
language sql
immutable
set search_path = ''
as $$
  select 'rascunho-2026-11-17'::text;
$$;

create function public.guardian_whatsapp_consent_version()
returns text
language sql
immutable
set search_path = ''
as $$
  select 'rascunho-2026-11-17'::text;
$$;

revoke execute on function public.guardian_terms_version() from public, anon, authenticated;
revoke execute on function public.guardian_whatsapp_consent_version()
  from public, anon, authenticated;
grant execute on function public.guardian_terms_version() to service_role;
grant execute on function public.guardian_whatsapp_consent_version() to service_role;

-- ===========================================================================
-- 2. consents: histórico, uma linha por decisão (nunca se altera nem se apaga pelo app)
-- ===========================================================================

create table public.consents (
  id uuid primary key default gen_random_uuid(),
  created_at timestamptz not null default now(),
  school_id uuid not null,
  guardian_id uuid not null,
  kind text not null
    constraint consents_kind_values check (kind in ('terms_privacy', 'whatsapp_messages')),
  version text not null
    constraint consents_version_format check (version ~ '^[a-z0-9.-]{1,40}$'),
  -- WhatsApp: true = autorizou, false = parou de receber. Termos: só o aceite é gravado.
  granted boolean not null,
  source text not null default 'guardian_page'
    constraint consents_source_values check (source in ('guardian_page')),
  constraint consents_terms_only_granted check (kind <> 'terms_privacy' or granted),
  constraint consents_guardian_fkey foreign key (guardian_id, school_id)
    references public.guardians (id, school_id) on delete cascade
);

-- Sem IP nem navegador: dados mínimos. A data e a versão bastam para provar o aceite.

create index consents_guardian_kind_idx
  on public.consents (guardian_id, kind, created_at desc, id desc);
create index consents_school_id_idx on public.consents (school_id);

alter table public.consents enable row level security;

-- Dono e admin leem (a ficha do aluno mostra se o responsável aceitou e autorizou). Ninguém do
-- app escreve: só guardian_page_consent (security definer), pela rota da página.
create policy consents_select on public.consents
  for select to authenticated
  using (public.is_member(school_id, array['owner', 'admin']));

grant select on public.consents to authenticated;
grant select on public.consents to service_role;

-- ===========================================================================
-- 3. Estado atual do responsável (uso interno)
-- ===========================================================================

-- Aceitou os termos na versão atual.
create function public.guardian_terms_accepted(p_guardian_id uuid)
returns boolean
language sql
stable
set search_path = ''
as $$
  select exists (
    select 1
    from public.consents c
    where c.guardian_id = p_guardian_id
      and c.kind = 'terms_privacy'
      and c.version = public.guardian_terms_version()
  );
$$;

-- A última decisão sobre o WhatsApp é "autorizou" (de qualquer versão do texto). Sem decisão:
-- não autorizado.
create function public.guardian_whatsapp_allowed(p_guardian_id uuid)
returns boolean
language sql
stable
set search_path = ''
as $$
  select coalesce((
    select c.granted
    from public.consents c
    where c.guardian_id = p_guardian_id
      and c.kind = 'whatsapp_messages'
    order by c.created_at desc, c.id desc
    limit 1
  ), false);
$$;

revoke execute on function public.guardian_terms_accepted(uuid) from public, anon, authenticated;
revoke execute on function public.guardian_whatsapp_allowed(uuid)
  from public, anon, authenticated;
grant execute on function public.guardian_terms_accepted(uuid) to service_role;
grant execute on function public.guardian_whatsapp_allowed(uuid) to service_role;

-- ===========================================================================
-- 4. Link do responsável: valendo (sem olhar o aceite) e valendo com os termos aceitos
-- ===========================================================================

-- O corpo antigo da guardian_link_resolve: link valendo, aceite ou não. Só a
-- guardian_page_access (cabeçalho e tela dos termos) e a guardian_page_consent usam.
create function public.guardian_link_resolve_open(p_token text)
returns table (guardian_id uuid, school_id uuid, expires_at timestamptz)
language sql
stable
set search_path = ''
as $$
  select l.guardian_id, l.school_id, l.expires_at
  from public.guardian_links l
  where p_token ~ '^[A-Za-z0-9_-]{43}$'
    and l.token_hash = public.guardian_link_token_hash(p_token)
    and l.expires_at > pg_catalog.now();
$$;

revoke execute on function public.guardian_link_resolve_open(text) from public, anon, authenticated;
grant execute on function public.guardian_link_resolve_open(text) to service_role;

-- A partir daqui, guardian_link_resolve só devolve o responsável que aceitou os termos na
-- versão atual. Com isso, guardian_page_invoices, guardian_page_attendance e
-- guardian_page_announcements (que já chamam esta função) devolvem null antes do aceite, sem
-- mudar o corpo delas. Mesma assinatura: o execute da service role continua.
create or replace function public.guardian_link_resolve(p_token text)
returns table (guardian_id uuid, school_id uuid, expires_at timestamptz)
language sql
stable
set search_path = ''
as $$
  select r.guardian_id, r.school_id, r.expires_at
  from public.guardian_link_resolve_open(p_token) r
  where public.guardian_terms_accepted(r.guardian_id);
$$;

-- ===========================================================================
-- 5. Cabeçalho da página: com o estado do consentimento; filhos só depois do aceite
-- ===========================================================================

create or replace function public.guardian_page_access(p_token text)
returns jsonb
language plpgsql
stable
set search_path = ''
as $$
declare
  v_guardian_id uuid;
  v_school_id uuid;
  v_expires_at timestamptz;
  v_accepted boolean;
begin
  select r.guardian_id, r.school_id, r.expires_at
    into v_guardian_id, v_school_id, v_expires_at
  from public.guardian_link_resolve_open(p_token) r;

  if v_guardian_id is null then
    return null;
  end if;

  v_accepted := public.guardian_terms_accepted(v_guardian_id);

  return (
    select pg_catalog.jsonb_build_object(
      'school', pg_catalog.jsonb_build_object(
        'name', s.name,
        'brandColor', s.brand_color,
        'timezone', s.timezone,
        'logoPath', s.logo_path
      ),
      'guardian', pg_catalog.jsonb_build_object(
        'firstName', pg_catalog.substring(g.name, '\S+')
      ),
      -- Antes do aceite, nenhum dado da criança: só a escola e o primeiro nome de quem abriu.
      'children', case when v_accepted then coalesce((
        select pg_catalog.jsonb_agg(
          pg_catalog.jsonb_build_object(
            'id', st.id,
            'firstName', pg_catalog.substring(st.name, '\S+')
          )
          order by st.name, st.id
        )
        from public.students st
        where st.guardian_id = g.id and st.school_id = g.school_id and st.active
      ), '[]'::jsonb) else '[]'::jsonb end,
      'expiresAt', v_expires_at,
      'consent', pg_catalog.jsonb_build_object(
        'termsVersion', public.guardian_terms_version(),
        'termsAccepted', v_accepted,
        'whatsappVersion', public.guardian_whatsapp_consent_version(),
        'whatsappAllowed', public.guardian_whatsapp_allowed(v_guardian_id)
      )
    )
    from public.guardians g
    join public.schools s on s.id = g.school_id
    where g.id = v_guardian_id and g.school_id = v_school_id
  );
end;
$$;

-- ===========================================================================
-- 6. Gravar o aceite e a decisão do WhatsApp (só a service role, pela rota da página)
-- ===========================================================================

-- p_terms_version: a versão que a página mostrou (null = não mexe nos termos). Versão
-- diferente da atual: recusa (a página estava com o texto antigo). Já aceita: não grava de novo.
-- p_whatsapp: true autoriza, false para de receber, null não mexe. Só depois do aceite. Igual à
-- decisão atual: não grava de novo.
-- Link que não vale: null (como as leituras). Nenhuma mensagem de erro leva o token.
create function public.guardian_page_consent(
  p_token text,
  p_terms_version text,
  p_whatsapp boolean
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_guardian_id uuid;
  v_school_id uuid;
  v_accepted boolean;
begin
  select r.guardian_id, r.school_id into v_guardian_id, v_school_id
  from public.guardian_link_resolve_open(p_token) r;

  if v_guardian_id is null then
    return null;
  end if;

  -- Toque duplo ou duas abas ao mesmo tempo: um de cada vez por responsável, sem linha repetida.
  perform 1 from public.guardians g where g.id = v_guardian_id for update;

  v_accepted := public.guardian_terms_accepted(v_guardian_id);

  if p_terms_version is not null then
    if p_terms_version <> public.guardian_terms_version() then
      raise exception 'Os termos mudaram. Atualize a página e leia de novo.'
        using errcode = 'P0001', hint = 'terms_version_outdated';
    end if;
    if not v_accepted then
      insert into public.consents (school_id, guardian_id, kind, version, granted)
      values (v_school_id, v_guardian_id, 'terms_privacy', p_terms_version, true);
      v_accepted := true;
    end if;
  end if;

  if p_whatsapp is not null then
    if not v_accepted then
      raise exception 'Aceite os termos antes de escolher as mensagens.'
        using errcode = 'P0001', hint = 'terms_not_accepted';
    end if;
    if p_whatsapp is distinct from public.guardian_whatsapp_allowed(v_guardian_id) then
      insert into public.consents (school_id, guardian_id, kind, version, granted)
      values (
        v_school_id,
        v_guardian_id,
        'whatsapp_messages',
        public.guardian_whatsapp_consent_version(),
        p_whatsapp
      );
    end if;
  end if;

  return pg_catalog.jsonb_build_object(
    'termsAccepted', v_accepted,
    'whatsappAllowed', public.guardian_whatsapp_allowed(v_guardian_id)
  );
end;
$$;

revoke execute on function public.guardian_page_consent(text, text, boolean)
  from public, anon, authenticated;
grant execute on function public.guardian_page_consent(text, text, boolean) to service_role;

-- ===========================================================================
-- 7. notification_log: a situação 'skipped' (WhatsApp sem consentimento, não sai)
-- ===========================================================================

-- finish_notification e finish_announcement_delivery só mudam linhas 'queued': uma 'skipped'
-- fica como está.
alter table public.notification_log
  drop constraint notification_log_status_values,
  add constraint notification_log_status_values
    check (status in ('queued', 'sent', 'failed', 'skipped'));

-- ===========================================================================
-- 8. Lembretes: WhatsApp só com consentimento
-- ===========================================================================

-- Corpo igual ao da 20261117120000, com o WhatsApp sem consentimento: a linha é gravada como
-- 'skipped' (a trava continua: o mesmo lembrete não sai depois pelo WhatsApp) e o item volta em
-- `skipped` com o motivo 'no_whatsapp_consent'. O e-mail segue como antes.
create or replace function public.claim_notifications(p_school_id uuid, p_items jsonb)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_item jsonb;
  v_invoice public.invoices;
  v_kind text;
  v_channel text;
  v_has_email boolean;
  v_log_id uuid;
  v_reason text;
  v_claimed jsonb := '[]'::jsonb;
  v_skipped jsonb := '[]'::jsonb;
begin
  if p_school_id is null
    or p_items is null
    or pg_catalog.jsonb_typeof(p_items) <> 'array'
    or pg_catalog.jsonb_array_length(p_items) > 500
  then
    raise exception 'Lista de notificações inválida.'
      using errcode = '22023', hint = 'notification_items_invalid';
  end if;

  for v_item in
    select e.value
    from pg_catalog.jsonb_array_elements(p_items) as e(value)
    order by e.value ->> 'invoice_id', e.value ->> 'kind', e.value ->> 'channel'
  loop
    v_kind := v_item ->> 'kind';
    v_channel := v_item ->> 'channel';
    v_invoice := null;
    v_log_id := null;
    v_reason := null;

    select * into v_invoice
    from public.invoices i
    where i.id = (v_item ->> 'invoice_id')::uuid
      and i.school_id = p_school_id
    for share;

    if v_invoice.id is null then
      v_reason := 'invoice_not_found';
    elsif v_kind = 'paid' and v_invoice.status not in ('paid', 'paid_manual') then
      v_reason := 'invoice_not_paid';
    elsif v_kind <> 'paid' and v_invoice.status not in ('pending', 'overdue') then
      v_reason := 'invoice_not_open';
    elsif v_channel = 'email' then
      select g.email is not null into v_has_email
      from public.guardians g
      where g.id = v_invoice.guardian_id and g.school_id = p_school_id;
      if not coalesce(v_has_email, false) then
        v_reason := 'no_email';
      end if;
    elsif v_channel = 'whatsapp'
      and not public.guardian_whatsapp_allowed(v_invoice.guardian_id)
    then
      -- Sem consentimento: grava 'skipped' (o painel mostra "ainda não autorizou").
      insert into public.notification_log
        (school_id, invoice_id, guardian_id, kind, channel, status)
      values (p_school_id, v_invoice.id, v_invoice.guardian_id, v_kind, v_channel, 'skipped')
      on conflict on constraint notification_log_once do nothing
      returning id into v_log_id;
      v_reason := case when v_log_id is null then 'already_claimed' else 'no_whatsapp_consent' end;
    end if;

    if v_reason is null then
      -- Tipo ou canal fora da lista: o check da tabela recusa e nada da reserva fica gravado.
      insert into public.notification_log (school_id, invoice_id, guardian_id, kind, channel)
      values (p_school_id, v_invoice.id, v_invoice.guardian_id, v_kind, v_channel)
      on conflict on constraint notification_log_once do nothing
      returning id into v_log_id;

      if v_log_id is null then
        v_reason := 'already_claimed';
      end if;
    end if;

    if v_reason is null then
      v_claimed := v_claimed || pg_catalog.jsonb_build_object(
        'id', v_log_id,
        'invoice_id', v_invoice.id,
        'guardian_id', v_invoice.guardian_id,
        'kind', v_kind,
        'channel', v_channel
      );
    else
      v_skipped := v_skipped || pg_catalog.jsonb_build_object(
        'invoice_id', v_item ->> 'invoice_id',
        'kind', v_kind,
        'channel', v_channel,
        'reason', v_reason
      );
    end if;
  end loop;

  return pg_catalog.jsonb_build_object('claimed', v_claimed, 'skipped', v_skipped);
end;
$$;

-- ===========================================================================
-- 9. Comunicados: WhatsApp só com consentimento
-- ===========================================================================

-- Corpo igual ao da 20261118120000, com o WhatsApp de quem não autorizou gravado como
-- 'skipped' (não volta em `claimed`, então não sai). A linha faz o comunicado aparecer na
-- página do responsável e no grupo "ainda não autorizaram" dos envios. O e-mail segue.
create or replace function public.claim_announcement(p_id uuid)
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
    select g.id,
      g.email is not null as has_email,
      public.guardian_whatsapp_allowed(g.id) as whatsapp_allowed
    from public.guardians g
    where g.school_id = v_row.school_id
      and g.id = any (array(select rc.guardian_id from rc))
  ),
  ins as (
    insert into public.notification_log
      (school_id, announcement_id, guardian_id, kind, channel, status)
    select v_row.school_id, v_row.id, gu.id, 'announcement', ch.channel,
      case when ch.channel = 'whatsapp' and not gu.whatsapp_allowed then 'skipped' else 'queued' end
    from gu
    cross join (values ('whatsapp'), ('email')) as ch(channel)
    where ch.channel = 'whatsapp' or gu.has_email
    order by gu.id, ch.channel
    on conflict on constraint notification_log_announcement_once do nothing
    returning id, guardian_id, channel, status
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
    ) filter (where ins.status = 'queued'),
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

-- ===========================================================================
-- 10. Painel "quem não recebeu" (Financeiro): falhas e "ainda não autorizaram" separados
-- ===========================================================================

-- Corpo igual ao da 20261118120000, com o motivo de cada item (`reason`):
--   'failed': algum canal falhou, ou ficou na fila há mais de 15 minutos (como antes);
--   'without_consent': nenhum canal saiu e o WhatsApp foi pulado por falta de consentimento,
--   sem falha. Quem autorizou depois sai desta lista (o próximo lembrete já vai pelo WhatsApp).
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
      pg_catalog.bool_or(
        lg.status = 'failed'
        or (lg.status = 'queued' and lg.created_at <= pg_catalog.now() - interval '15 minutes')
      ) as any_failed,
      pg_catalog.array_agg(distinct lg.channel order by lg.channel) as channels
    from lg
    group by lg.guardian_id, lg.invoice_id, lg.kind
  ),
  latest as materialized (
    select distinct on (r.guardian_id)
      r.guardian_id, r.invoice_id, r.kind, r.at, r.reached, r.in_flight, r.any_failed,
      r.channels
    from rounds r
    order by r.guardian_id, r.at desc, r.invoice_id, r.kind
  ),
  failed as materialized (
    select latest.guardian_id, latest.invoice_id, latest.kind, latest.at, latest.channels,
      case when latest.any_failed then 'failed' else 'without_consent' end as reason
    from latest
    where not latest.reached and not latest.in_flight
  ),
  -- A última decisão de WhatsApp de cada um (dono e admin leem consents pelo RLS).
  co as materialized (
    select distinct on (c.guardian_id) c.guardian_id, c.granted
    from public.consents c
    where c.school_id = p_school_id
      and c.kind = 'whatsapp_messages'
      and c.guardian_id = any (array(select failed.guardian_id from failed))
    order by c.guardian_id, c.created_at desc, c.id desc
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
          'invoice_status', inv.status,
          'reason', failed.reason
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
  left join co on co.guardian_id = failed.guardian_id
  where (failed.kind = 'paid' or inv.status in ('pending', 'overdue'))
    and not (failed.reason = 'without_consent' and coalesce(co.granted, false));

  return v_result;
end;
$$;

-- ===========================================================================
-- 11. Envios do comunicado: "não receberam" e "ainda não autorizaram" separados
-- ===========================================================================

-- Corpo igual ao da 20261118120000, com o grupo `without_consent`: nenhum canal saiu, nenhum
-- falhou e o WhatsApp foi pulado por falta de consentimento. `not_received` continua sendo
-- quem teve falha (ou ficou na fila há mais de 15 minutos).
create or replace function public.announcement_deliveries(p_id uuid)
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
      ) as in_flight,
      pg_catalog.bool_or(
        lg.status = 'failed'
        or (lg.status = 'queued' and lg.created_at <= pg_catalog.now() - interval '15 minutes')
      ) as any_failed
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
       from gu
       join per on per.guardian_id = gu.id
       where per.any_failed),
      '[]'::jsonb
    ),
    'without_consent', coalesce(
      (select pg_catalog.jsonb_agg(
         pg_catalog.jsonb_build_object('guardian_id', gu.id, 'name', gu.name, 'phone', gu.phone)
         order by gu.name, gu.id)
       from gu
       join per on per.guardian_id = gu.id
       where not per.any_failed),
      '[]'::jsonb
    )
  ) into v_result;

  return v_result;
end;
$$;
