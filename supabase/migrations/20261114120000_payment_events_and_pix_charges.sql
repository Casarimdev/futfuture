-- Tarefa 11: Pix no provedor (fake nesta tarefa), registro dos webhooks e baixa pelo provedor.
-- Ver "Pagamentos" em docs/arquitetura.md.
--
-- Escrita só pela service role, em apps/api/src/system (jobs e webhook). O usuário continua sem
-- escrita em invoices e não lê nem escreve payment_events.
-- Nenhuma mensagem de erro daqui leva valor recebido.

-- ===========================================================================
-- 1. Cobrança no provedor
-- ===========================================================================

alter table public.invoices
  -- Texto do Pix copia e cola (o QR Code é a imagem deste mesmo texto).
  add column pix_copy_paste text
    constraint invoices_pix_copy_paste_length check (char_length(pix_copy_paste) between 1 and 512),
  add column pix_expires_at timestamptz,
  add constraint invoices_pix_needs_charge
    check (pix_copy_paste is null or provider_charge_id is not null),
  add constraint invoices_pix_expires_needs_pix
    check (pix_expires_at is null or pix_copy_paste is not null),
  -- Paga pelo provedor: por Pix, com a cobrança no provedor e o valor exato.
  add constraint invoices_provider_paid check (
    status <> 'paid'
    or (method in ('pix', 'pix_automatic')
        and provider_charge_id is not null
        and paid_amount_cents = amount_cents)
  ),
  -- O webhook acha a cobrança por aqui; a mesma cobrança do provedor não serve a duas nossas.
  add constraint invoices_provider_charge_key unique (provider, provider_charge_id),
  -- Para a FK composta de payment_events.
  add constraint invoices_id_school_id_key unique (id, school_id);

-- ===========================================================================
-- 2. Gatilho (corpo inteiro; só o bloco "Tarefa 11" é novo)
-- ===========================================================================

-- Depois de criada, a cobrança não muda de aluno, responsável, mês, valor nem vencimento, e o
-- status só anda pelo desenho da arquitetura. Paga ou cancelada não muda mais, com uma exceção:
-- desfazer o pagamento por fora (undo_manual_payment), que volta paid_manual para pending ou
-- overdue só quando a mesma atualização grava um reopened_at novo, limpa os campos do pagamento
-- e põe a situação certa para o vencimento no fuso da escola.
-- Tarefa 11: a cobrança no provedor (provider, provider_charge_id e o Pix) é gravada uma vez só,
-- com a cobrança em aberto, e depois não muda nem some.
create or replace function public.invoices_guard_update()
returns trigger
language plpgsql
security invoker
set search_path = ''
as $$
declare
  v_reopen boolean;
begin
  v_reopen := old.status = 'paid_manual'
    and new.status in ('pending', 'overdue')
    and new.reopened_at is not null
    and new.reopened_at is distinct from old.reopened_at
    and new.method is null
    and new.closed_by is null
    and new.paid_at is null
    and new.paid_amount_cents is null
    and new.status = case
      when new.due_date < public.school_today(new.school_id) then 'overdue'
      else 'pending'
    end;

  if old.status in ('paid', 'paid_manual', 'cancelled') and not v_reopen then
    raise exception 'Esta cobrança já foi encerrada e não muda mais.'
      using errcode = 'P0001', hint = 'invoice_closed';
  end if;
  if (new.id, new.created_at, new.school_id, new.student_id, new.guardian_id,
      new.tuition_plan_id, new.reference_month, new.amount_cents, new.due_date)
    is distinct from
     (old.id, old.created_at, old.school_id, old.student_id, old.guardian_id,
      old.tuition_plan_id, old.reference_month, old.amount_cents, old.due_date)
  then
    raise exception 'Os dados da cobrança não mudam depois de criada.'
      using errcode = 'P0001', hint = 'invoice_immutable';
  end if;
  -- O registro do desfazer só muda ao desfazer.
  if not v_reopen
    and (new.reopened_at, new.reopened_by) is distinct from (old.reopened_at, old.reopened_by)
  then
    raise exception 'Os dados da cobrança não mudam depois de criada.'
      using errcode = 'P0001', hint = 'invoice_immutable';
  end if;
  -- Tarefa 11: só de "sem cobrança no provedor" para "com cobrança e Pix", uma vez.
  if (new.provider, new.provider_charge_id, new.pix_copy_paste, new.pix_expires_at)
      is distinct from
     (old.provider, old.provider_charge_id, old.pix_copy_paste, old.pix_expires_at)
    and not (
      old.provider is null and old.provider_charge_id is null
      and old.pix_copy_paste is null and old.pix_expires_at is null
      and new.provider is not null and new.provider_charge_id is not null
    )
  then
    raise exception 'A cobrança no provedor não muda depois de criada.'
      using errcode = 'P0001', hint = 'invoice_charge_immutable';
  end if;
  if new.status is distinct from old.status and not (
    (old.status = 'pending' and new.status in ('overdue', 'paid', 'paid_manual', 'cancelled'))
    or (old.status = 'overdue' and new.status in ('paid', 'paid_manual', 'cancelled'))
    or v_reopen
  ) then
    raise exception 'Essa mudança de situação da cobrança não é permitida.'
      using errcode = 'P0001', hint = 'invoice_status_transition';
  end if;
  return new;
end;
$$;

-- O gatilho já existe (tarefa 9) e passa a usar este corpo; o revoke também segue.

-- ===========================================================================
-- 3. Registro dos webhooks
-- ===========================================================================

-- Um evento por (provider, provider_event_id): é a trava da idempotência. Não guarda o corpo do
-- provedor (pode ter nome e CPF do pagador), só os campos que a baixa usa e o sha256 do corpo.
-- school_id e invoice_id ficam nulos quando a cobrança não é achada.
create table public.payment_events (
  id uuid primary key default gen_random_uuid(),
  created_at timestamptz not null default now(),
  provider text not null
    constraint payment_events_provider_format check (provider ~ '^[a-z_]{1,40}$'),
  provider_event_id text not null
    constraint payment_events_provider_event_id_length
    check (char_length(provider_event_id) between 1 and 200),
  -- Nosso vocabulário: 'charge.paid' dá baixa; os outros só ficam registrados.
  type text not null
    constraint payment_events_type_format check (type ~ '^[a-z_.]{1,60}$'),
  provider_charge_id text
    constraint payment_events_provider_charge_id_length
    check (char_length(provider_charge_id) between 1 and 200),
  -- Valor que o provedor diz ter recebido, em centavos.
  amount_cents integer constraint payment_events_amount_positive check (amount_cents > 0),
  occurred_at timestamptz,
  body_sha256 text not null
    constraint payment_events_body_sha256_format check (body_sha256 ~ '^[0-9a-f]{64}$'),
  school_id uuid references public.schools on delete cascade,
  invoice_id uuid,
  -- paid: deu baixa. already_paid: a cobrança já estava paga pelo provedor (outro evento do
  -- mesmo pagamento). invoice_closed: paga por fora ou cancelada, não muda. amount_mismatch:
  -- valor diferente da cobrança, não muda. invoice_not_found. ignored: tipo que não dá baixa.
  outcome text not null
    constraint payment_events_outcome_values check (outcome in (
      'paid', 'already_paid', 'invoice_closed', 'amount_mismatch', 'invoice_not_found', 'ignored'
    )),
  processed_at timestamptz not null default now(),
  constraint payment_events_provider_event_key unique (provider, provider_event_id),
  constraint payment_events_invoice_school check ((invoice_id is null) = (school_id is null)),
  constraint payment_events_invoice_fkey foreign key (invoice_id, school_id)
    references public.invoices (id, school_id)
);

create index payment_events_school_id_idx on public.payment_events (school_id);
create index payment_events_invoice_id_idx on public.payment_events (invoice_id);

-- RLS ligado e nenhuma política: o app não lê nem escreve. A service role só lê (testes e o
-- simulador); a escrita é só pela record_payment_event.
alter table public.payment_events enable row level security;
grant select on public.payment_events to service_role;

-- ===========================================================================
-- 4. Baixa pelo provedor (só a service role, pelo webhook)
-- ===========================================================================

-- Uma transação: registra o evento e, se for pagamento, dá baixa na cobrança.
--   1. Insere o evento com ON CONFLICT DO NOTHING na trava (provider, provider_event_id). Um
--      evento repetido, mesmo chegando ao mesmo tempo, espera o primeiro terminar e não insere:
--      devolve 'duplicate' sem mexer em nada.
--   2. Trava a cobrança (for update), então dois eventos diferentes do mesmo pagamento, ou o
--      webhook e uma baixa por fora, passam um de cada vez.
--   3. Só pending ou overdue com o valor exato vira paid. Valor diferente, cobrança encerrada ou
--      não achada: a cobrança não muda e o caso fica no evento.
-- Se qualquer passo falhar, nada fica gravado e o provedor manda de novo.
create function public.record_payment_event(
  p_provider text,
  p_provider_event_id text,
  p_type text,
  p_provider_charge_id text,
  p_amount_cents integer,
  p_occurred_at timestamptz,
  p_body_sha256 text
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_event_id uuid;
  v_invoice public.invoices;
  v_outcome text;
begin
  insert into public.payment_events (
    provider, provider_event_id, type, provider_charge_id, amount_cents, occurred_at,
    body_sha256, outcome
  )
  values (
    p_provider, p_provider_event_id, p_type, p_provider_charge_id, p_amount_cents,
    p_occurred_at, p_body_sha256, 'ignored'
  )
  on conflict (provider, provider_event_id) do nothing
  returning id into v_event_id;

  if v_event_id is null then
    return pg_catalog.jsonb_build_object('outcome', 'duplicate');
  end if;

  if p_type = 'charge.paid' then
    if p_provider_charge_id is not null then
      select * into v_invoice
      from public.invoices i
      where i.provider = p_provider and i.provider_charge_id = p_provider_charge_id
      for update;
    end if;

    if v_invoice.id is null then
      v_outcome := 'invoice_not_found';
    elsif v_invoice.status = 'paid' then
      v_outcome := 'already_paid';
    elsif v_invoice.status not in ('pending', 'overdue') then
      v_outcome := 'invoice_closed';
    elsif p_amount_cents is distinct from v_invoice.amount_cents then
      v_outcome := 'amount_mismatch';
    else
      update public.invoices i
      set status = 'paid',
          method = 'pix',
          paid_amount_cents = p_amount_cents,
          -- Data informada pelo provedor, nunca no futuro.
          paid_at = least(coalesce(p_occurred_at, pg_catalog.now()), pg_catalog.now())
      where i.id = v_invoice.id;
      v_outcome := 'paid';
    end if;

    update public.payment_events e
    set outcome = v_outcome,
        invoice_id = v_invoice.id,
        school_id = v_invoice.school_id
    where e.id = v_event_id;
  else
    v_outcome := 'ignored';
  end if;

  return pg_catalog.jsonb_build_object(
    'outcome', v_outcome,
    'event_id', v_event_id,
    'invoice_id', v_invoice.id,
    'school_id', v_invoice.school_id
  );
end;
$$;

revoke execute on function public.record_payment_event(text, text, text, text, integer, timestamptz, text)
  from public, anon, authenticated;
grant execute on function public.record_payment_event(text, text, text, text, integer, timestamptz, text)
  to service_role;
