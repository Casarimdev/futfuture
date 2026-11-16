-- Tarefa 14: registro das notificações de cobrança e a trava de "um lembrete sai uma vez só".
-- Ver "Notificações" em docs/arquitetura.md.
--
-- Não guarda o texto montado, o telefone nem o e-mail: só cobrança, responsável, tipo, canal,
-- status e datas. Escrita só pela service role (job send-reminders e webhook), pelas funções
-- claim_notifications e finish_notification. O app só lê, e só dono e admin.

-- ===========================================================================
-- 1. Tabela
-- ===========================================================================

-- Uma linha por (cobrança, tipo, canal): é a trava. A linha nasce 'queued' antes do envio
-- (claim_notifications) e vira 'sent' ou 'failed' depois (finish_notification). Quem não
-- conseguiu inserir a linha não envia. Envio que parou no meio fica 'queued' e não é repetido.
create table public.notification_log (
  id uuid primary key default gen_random_uuid(),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  school_id uuid not null references public.schools on delete cascade,
  invoice_id uuid not null,
  guardian_id uuid not null,
  kind text not null
    constraint notification_log_kind_values check (kind in (
      'invoice_created', 'reminder_before', 'due_today',
      'overdue_1', 'overdue_7', 'overdue_15', 'paid'
    )),
  channel text not null
    constraint notification_log_channel_values check (channel in ('whatsapp', 'email')),
  status text not null default 'queued'
    constraint notification_log_status_values check (status in ('queued', 'sent', 'failed')),
  constraint notification_log_once unique (invoice_id, kind, channel),
  -- Cobrança e responsável sempre da mesma escola da linha.
  constraint notification_log_invoice_fkey foreign key (invoice_id, school_id)
    references public.invoices (id, school_id),
  constraint notification_log_guardian_fkey foreign key (guardian_id, school_id)
    references public.guardians (id, school_id)
);

create index notification_log_school_guardian_idx
  on public.notification_log (school_id, guardian_id, created_at desc);
create index notification_log_guardian_id_idx on public.notification_log (guardian_id);

-- Só dono e admin leem (o painel "quem não recebeu"); ninguém do app escreve.
alter table public.notification_log enable row level security;

create policy notification_log_select on public.notification_log
  for select to authenticated
  using (public.is_member(school_id, array['owner', 'admin']));

grant select on public.notification_log to authenticated;
grant select on public.notification_log to service_role;

-- ===========================================================================
-- 2. Reserva do envio (só a service role)
-- ===========================================================================

-- Reserva os envios de uma escola: insere uma linha 'queued' por item com ON CONFLICT DO
-- NOTHING na trava (invoice_id, kind, channel). Dois jobs ao mesmo tempo: o segundo espera o
-- primeiro terminar e não insere ('already_claimed'). Só envia quem recebeu o item em 'claimed'.
-- Com a cobrança travada (for share, então um pagamento em andamento termina antes), confere que
-- ela ainda pede esse tipo: lembrete só em aberta (pending/overdue), 'paid' só em paga
-- (paid/paid_manual). E-mail só se o responsável tem e-mail.
-- Qual lembrete vale em cada dia (no fuso da escola) é decidido em packages/shared
-- (reminderKindFor), pelo job.
-- Os itens são percorridos em ordem (cobrança, tipo, canal): duas reservas simultâneas esperam
-- uma pela outra sempre na mesma ordem e não travam em ciclo.
create function public.claim_notifications(p_school_id uuid, p_items jsonb)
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

revoke execute on function public.claim_notifications(uuid, jsonb)
  from public, anon, authenticated;
grant execute on function public.claim_notifications(uuid, jsonb) to service_role;

-- ===========================================================================
-- 3. Resultado do envio (só a service role)
-- ===========================================================================

-- Grava o resultado de um envio reservado. Só sai de 'queued', uma vez: 'sent' e 'failed' não
-- mudam mais (falha não é repetida sozinha; aparece no painel "quem não recebeu").
-- Devolve false se a linha não existe nessa escola ou já tinha resultado.
create function public.finish_notification(p_school_id uuid, p_id uuid, p_status text)
returns boolean
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_count integer;
begin
  if p_status is null or p_status not in ('sent', 'failed') then
    raise exception 'Resultado de envio inválido.'
      using errcode = '22023', hint = 'notification_status_invalid';
  end if;

  update public.notification_log l
  set status = p_status,
      updated_at = pg_catalog.now()
  where l.id = p_id
    and l.school_id = p_school_id
    and l.status = 'queued';

  get diagnostics v_count = row_count;
  return v_count = 1;
end;
$$;

revoke execute on function public.finish_notification(uuid, uuid, text)
  from public, anon, authenticated;
grant execute on function public.finish_notification(uuid, uuid, text) to service_role;

-- ===========================================================================
-- 4. Painel "quem não recebeu" (dono e admin)
-- ===========================================================================

-- Responsáveis cuja última notificação não chegou. A última de cada responsável é a rodada mais
-- recente (uma cobrança e um tipo, com seus canais). Não chegou quando nenhum canal dela foi
-- enviado: todos 'failed', ou 'queued' há mais de 15 minutos (o envio parou no meio e não é
-- repetido). Lembrete de cobrança que já foi paga ou cancelada sai da lista (não serve mais);
-- 'paid' que falhou fica.
-- security invoker: o RLS vale (só dono e admin). Cada tabela é lida uma vez, numa CTE
-- materialized, e o resultado é um jsonb só (sem o corte de max_rows).
create function public.notification_failures(p_school_id uuid)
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

revoke execute on function public.notification_failures(uuid) from public, anon;
grant execute on function public.notification_failures(uuid) to authenticated;
