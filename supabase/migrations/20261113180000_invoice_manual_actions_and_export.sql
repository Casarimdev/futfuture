-- Tarefa 10: baixa manual, desfazer a baixa, cancelamento, inativação com cobranças em aberto,
-- leitura do painel financeiro e exportação dos dados da escola.
-- Ver "Mensalidades e cobranças" em docs/arquitetura.md.
--
-- O usuário continua sem escrita direta em invoices: baixa, desfazer e cancelamento só pelas
-- funções security definer abaixo, que conferem papel e escola. As leituras são security
-- invoker (o RLS do usuário vale) e devolvem um jsonb só (sem o corte de max_rows).
-- Nenhuma mensagem de erro daqui leva valor digitado.

-- ===========================================================================
-- 1. Colunas e checks
-- ===========================================================================

alter table public.invoices
  -- Quem deu baixa por fora ou cancelou (nulo nas demais situações).
  add column closed_by uuid references auth.users on delete set null,
  add column cancelled_at timestamptz,
  -- Último "desfazer pagamento por fora".
  add column reopened_at timestamptz,
  add column reopened_by uuid references auth.users on delete set null,
  add constraint invoices_cancelled_fields
    check ((status = 'cancelled') = (cancelled_at is not null)),
  add constraint invoices_manual_method
    check ((status = 'paid_manual') = (method is not distinct from 'manual')),
  add constraint invoices_closed_by_status
    check (closed_by is null or status in ('paid_manual', 'cancelled')),
  add constraint invoices_reopened_fields
    check (reopened_by is null or reopened_at is not null);

-- ===========================================================================
-- 2. Gatilhos
-- ===========================================================================

-- Mesmo corpo da tarefa 9; só o comentário do arquivo de casos muda (o arquivo é .ts).
create or replace function public.invoices_check_insert()
returns trigger
language plpgsql
security invoker
set search_path = ''
as $$
declare
  v_active boolean;
  v_guardian_id uuid;
  v_plan public.tuition_plans;
begin
  select s.active, s.guardian_id into v_active, v_guardian_id
  from public.students s
  where s.id = new.student_id and s.school_id = new.school_id
  for share;
  -- Sem linha: segue, e a FK composta recusa.
  if v_active is false then
    raise exception 'Este aluno está inativo e não recebe cobrança.'
      using errcode = 'P0001', hint = 'student_inactive';
  end if;
  if v_active and (v_guardian_id is null or new.guardian_id is distinct from v_guardian_id) then
    raise exception 'A cobrança precisa ser do responsável atual do aluno.'
      using errcode = 'P0001', hint = 'invoice_guardian_mismatch';
  end if;

  select * into v_plan
  from public.tuition_plans p
  where p.id = new.tuition_plan_id and p.school_id = new.school_id;
  -- Sem linha: segue, e a FK composta recusa.
  if v_plan.id is not null then
    if v_plan.student_id <> new.student_id
      or v_plan.start_month > new.reference_month
      -- Outra versão do aluno mais nova que esta e que já vale no mês: esta não é a do mês.
      or exists (
        select 1 from public.tuition_plans o
        where o.student_id = new.student_id
          and o.start_month > v_plan.start_month
          and o.start_month <= new.reference_month
      )
      -- Espelha discountedAmountCents (packages/shared/src/tuition.ts): centavos inteiros,
      -- centavo meio para cima. Divisão inteira de positivos = floor. Máximo 1.000.000 × 100,
      -- cabe em integer. Os dois lados são testados com os mesmos casos
      -- (packages/shared/test/fixtures/discountCases.ts).
      or new.amount_cents <> (v_plan.amount_cents * (100 - v_plan.discount_percent) + 50) / 100
    then
      raise exception 'A cobrança não confere com a mensalidade do aluno neste mês.'
        using errcode = 'P0001', hint = 'invoice_plan_mismatch';
    end if;
  end if;

  if new.status <> 'pending' or new.paid_at is not null or new.paid_amount_cents is not null then
    raise exception 'Toda cobrança nasce pendente.'
      using errcode = 'P0001', hint = 'invoice_invalid';
  end if;
  return new;
end;
$$;

-- Depois de criada, a cobrança não muda de aluno, responsável, mês, valor nem vencimento, e o
-- status só anda pelo desenho da arquitetura. Paga ou cancelada não muda mais, com uma exceção:
-- desfazer o pagamento por fora (undo_manual_payment), que volta paid_manual para pending ou
-- overdue só quando a mesma atualização grava um reopened_at novo, limpa os campos do pagamento
-- e põe a situação certa para o vencimento no fuso da escola.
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

-- Os gatilhos já existem (tarefa 9) e passam a usar os corpos novos; os revokes também seguem.

-- ===========================================================================
-- 3. Função interna (sem execute para o app; chamada pelas security definer)
-- ===========================================================================

-- Cobrança que o usuário pode mexer, travada até o fim da transação. Quem não é da escola
-- recebe "não encontrada" (não descobre que a cobrança existe); o coach recebe 42501. A trava
-- só vem depois de conferir o acesso.
create function public.invoice_for_edit(p_invoice_id uuid)
returns public.invoices
language plpgsql
security invoker
set search_path = ''
as $$
declare
  v_school_id uuid;
  v_invoice public.invoices;
begin
  if auth.uid() is null then
    raise exception 'Entre de novo para continuar.' using errcode = '42501';
  end if;
  select i.school_id into v_school_id from public.invoices i where i.id = p_invoice_id;
  if v_school_id is null or not public.is_member(v_school_id) then
    raise exception 'Não encontramos essa cobrança.'
      using errcode = 'P0002', hint = 'invoice_not_found';
  end if;
  if not public.is_member(v_school_id, array['owner', 'admin']) then
    raise exception 'Só o dono ou um administrador pode mexer nas cobranças.'
      using errcode = '42501';
  end if;
  select * into v_invoice from public.invoices i where i.id = p_invoice_id for update;
  return v_invoice;
end;
$$;

revoke execute on function public.invoice_for_edit(uuid) from public, anon, authenticated;

-- ===========================================================================
-- 4. Funções do app (security definer: o usuário não tem escrita em invoices)
-- ===========================================================================

-- "Marcar como pago por fora" (dinheiro, Pix direto): valor cheio, sem taxa. A data do
-- pagamento é a que o dono informa (padrão hoje no fuso da escola), de até 60 dias atrás até
-- hoje. Hoje grava o momento da baixa; outro dia grava meio-dia daquele dia no fuso da escola
-- (meio-dia: a data não muda ao mostrar em outro fuso).
create function public.mark_invoice_paid_manual(p_invoice_id uuid, p_paid_on date default null)
returns public.invoices
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_invoice public.invoices;
  v_timezone text;
  v_today date;
  v_paid_on date;
begin
  v_invoice := public.invoice_for_edit(p_invoice_id);
  if v_invoice.status not in ('pending', 'overdue') then
    raise exception 'Esta cobrança já foi encerrada e não muda mais.'
      using errcode = 'P0001', hint = 'invoice_closed';
  end if;

  select s.timezone into v_timezone from public.schools s where s.id = v_invoice.school_id;
  v_today := public.school_today(v_invoice.school_id);
  v_paid_on := coalesce(p_paid_on, v_today);
  if v_paid_on > v_today then
    raise exception 'A data do pagamento não pode ser depois de hoje.'
      using errcode = '22023', hint = 'invoice_paid_on_future';
  end if;
  if v_paid_on < v_today - 60 then
    raise exception 'A data do pagamento pode ser de até 60 dias atrás.'
      using errcode = '22023', hint = 'invoice_paid_on_too_old';
  end if;

  update public.invoices i
  set status = 'paid_manual',
      method = 'manual',
      paid_amount_cents = i.amount_cents,
      paid_at = case
        when v_paid_on = v_today then pg_catalog.now()
        else (v_paid_on + time '12:00') at time zone v_timezone
      end,
      closed_by = auth.uid()
  where i.id = v_invoice.id
  returning * into v_invoice;
  return v_invoice;
end;
$$;

revoke execute on function public.mark_invoice_paid_manual(uuid, date) from public, anon;
grant execute on function public.mark_invoice_paid_manual(uuid, date) to authenticated;

-- "Desfazer pagamento por fora": só paid_manual (nunca a paga pelo provedor). Volta para
-- overdue se o vencimento já passou no fuso da escola, senão para pending. clock_timestamp
-- (e não now): dois desfazer na mesma transação gravam momentos diferentes, como o gatilho pede.
create function public.undo_manual_payment(p_invoice_id uuid)
returns public.invoices
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_invoice public.invoices;
  v_today date;
begin
  v_invoice := public.invoice_for_edit(p_invoice_id);
  if v_invoice.status <> 'paid_manual' then
    raise exception 'Só dá para desfazer um pagamento marcado como pago por fora.'
      using errcode = 'P0001', hint = 'invoice_not_manual';
  end if;

  v_today := public.school_today(v_invoice.school_id);
  update public.invoices i
  set status = case when i.due_date < v_today then 'overdue' else 'pending' end,
      method = null,
      paid_at = null,
      paid_amount_cents = null,
      closed_by = null,
      reopened_at = pg_catalog.clock_timestamp(),
      reopened_by = auth.uid()
  where i.id = v_invoice.id
  returning * into v_invoice;
  return v_invoice;
end;
$$;

revoke execute on function public.undo_manual_payment(uuid) from public, anon;
grant execute on function public.undo_manual_payment(uuid) to authenticated;

-- "Cancelar cobrança": pendente ou atrasada vira cancelada. (Tarefa 11: quando houver
-- provider_charge_id, cancelar também no provedor.)
create function public.cancel_invoice(p_invoice_id uuid)
returns public.invoices
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_invoice public.invoices;
begin
  v_invoice := public.invoice_for_edit(p_invoice_id);
  if v_invoice.status not in ('pending', 'overdue') then
    raise exception 'Esta cobrança já foi encerrada e não muda mais.'
      using errcode = 'P0001', hint = 'invoice_closed';
  end if;

  update public.invoices i
  set status = 'cancelled',
      cancelled_at = pg_catalog.now(),
      closed_by = auth.uid()
  where i.id = v_invoice.id
  returning * into v_invoice;
  return v_invoice;
end;
$$;

revoke execute on function public.cancel_invoice(uuid) from public, anon;
grant execute on function public.cancel_invoice(uuid) to authenticated;

-- Inativar o aluno e, se o dono escolher, cancelar as cobranças dele em aberto (pendentes e
-- atrasadas), tudo junto. A trava no aluno faz a geração de cobrança dele esperar (o gatilho
-- de invoices lê o aluno com for share) e depois recusar, porque ele ficou inativo. O gatilho
-- students_close_enrollments encerra as matrículas, como no update direto. Reativar continua
-- sendo o update direto de active. Devolve {cancelled: n}.
create function public.deactivate_student(
  p_student_id uuid,
  p_cancel_open_invoices boolean default false
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_school_id uuid;
  v_active boolean;
  v_cancelled integer := 0;
begin
  if auth.uid() is null then
    raise exception 'Entre de novo para continuar.' using errcode = '42501';
  end if;
  select s.school_id into v_school_id from public.students s where s.id = p_student_id;
  if v_school_id is null or not public.is_member(v_school_id) then
    raise exception 'Não encontramos esse aluno.'
      using errcode = 'P0002', hint = 'student_not_found';
  end if;
  if not public.is_member(v_school_id, array['owner', 'admin']) then
    raise exception 'Só o dono ou um administrador pode mudar os alunos.'
      using errcode = '42501';
  end if;

  select s.active into v_active
  from public.students s
  where s.id = p_student_id
  for no key update;
  if v_active then
    update public.students s set active = false where s.id = p_student_id;
  end if;

  if p_cancel_open_invoices is true then
    update public.invoices i
    set status = 'cancelled',
        cancelled_at = pg_catalog.now(),
        closed_by = auth.uid()
    where i.student_id = p_student_id
      and i.school_id = v_school_id
      and i.status in ('pending', 'overdue');
    get diagnostics v_cancelled = row_count;
  end if;

  return pg_catalog.jsonb_build_object('cancelled', v_cancelled);
end;
$$;

revoke execute on function public.deactivate_student(uuid, boolean) from public, anon;
grant execute on function public.deactivate_student(uuid, boolean) to authenticated;

-- ===========================================================================
-- 5. Leituras (security invoker: o RLS do usuário vale)
-- ===========================================================================
-- Cada tabela é lida uma vez, numa CTE materialized filtrada pela escola (e pelos ids de outra
-- CTE); os joins são só entre CTEs. Sem isso o planejador pode reler uma tabela com RLS a cada
-- linha (ver 20261105230000_attendance_history_linear.sql).

-- Painel e lista do Financeiro: as cobranças do mês p_month e as em aberto vencidas de qualquer
-- mês (atrasadas, ou pendentes com vencimento antes de hoje enquanto o mark-overdue não rodou).
-- Telefone do responsável só para owner e admin, os únicos que passam da checagem.
create function public.finance_invoices(p_school_id uuid, p_month date)
returns jsonb
language plpgsql
stable
security invoker
set search_path = ''
as $$
declare
  v_today date;
  v_result jsonb;
begin
  if auth.uid() is null then
    raise exception 'Entre de novo para continuar.' using errcode = '42501';
  end if;
  if not public.is_member(p_school_id, array['owner', 'admin']) then
    raise exception 'Só o dono ou um administrador pode ver o financeiro.'
      using errcode = '42501';
  end if;
  if p_month is null or extract(day from p_month) <> 1 then
    raise exception 'Escolha um mês.'
      using errcode = '22023', hint = 'finance_month_invalid';
  end if;

  v_today := public.school_today(p_school_id);

  with inv as materialized (
    select i.id, i.student_id, i.guardian_id, i.reference_month, i.due_date, i.amount_cents,
      i.status, i.method, i.paid_at, i.paid_amount_cents, i.cancelled_at
    from public.invoices i
    where i.school_id = p_school_id
      and (
        i.reference_month = p_month
        or i.status = 'overdue'
        or (i.status = 'pending' and i.due_date < v_today)
      )
  ),
  st as materialized (
    select s.id, s.name, s.active
    from public.students s
    where s.school_id = p_school_id
      and s.id = any (array(select distinct inv.student_id from inv))
  ),
  gu as materialized (
    select g.id, g.name, g.phone
    from public.guardians g
    where g.school_id = p_school_id
      and g.id = any (array(select distinct inv.guardian_id from inv))
  ),
  en as materialized (
    select e.student_id, pg_catalog.array_agg(e.class_group_id order by e.class_group_id) as ids
    from public.enrollments e
    where e.school_id = p_school_id
      and e.end_date is null
      and e.student_id = any (array(select st.id from st))
    group by e.student_id
  )
  select pg_catalog.jsonb_build_object(
    'today', v_today,
    'month', p_month,
    'invoices', coalesce(
      pg_catalog.jsonb_agg(
        pg_catalog.jsonb_build_object(
          'id', inv.id,
          'student_id', inv.student_id,
          'student_name', st.name,
          'student_active', st.active,
          'guardian_name', gu.name,
          'guardian_phone', gu.phone,
          'class_group_ids', coalesce(pg_catalog.to_jsonb(en.ids), '[]'::jsonb),
          'reference_month', inv.reference_month,
          'due_date', inv.due_date,
          'amount_cents', inv.amount_cents,
          'status', inv.status,
          'method', inv.method,
          'paid_at', inv.paid_at,
          'paid_amount_cents', inv.paid_amount_cents,
          'cancelled_at', inv.cancelled_at
        )
        order by inv.due_date, st.name, inv.id
      ),
      '[]'::jsonb
    )
  )
  into v_result
  from inv
  left join st on st.id = inv.student_id
  left join gu on gu.id = inv.guardian_id
  left join en on en.student_id = inv.student_id;

  return v_result;
end;
$$;

revoke execute on function public.finance_invoices(uuid, date) from public, anon;
grant execute on function public.finance_invoices(uuid, date) to authenticated;

-- Exportação: os dados da escola para a planilha, só com as colunas aprovadas (lista explícita).
-- CPF (guardians.document, student_personal_data.document) e observações (notes) nunca são
-- lidos. Os ids vão no jsonb só para o app juntar as abas; a planilha não leva ids.
-- Mensalidade: a versão que vale neste mês (maior start_month <= mês atual).
create function public.school_export(p_school_id uuid)
returns jsonb
language plpgsql
stable
security invoker
set search_path = ''
as $$
declare
  v_today date;
  v_month date;
  v_result jsonb;
begin
  if auth.uid() is null then
    raise exception 'Entre de novo para continuar.' using errcode = '42501';
  end if;
  if not public.is_member(p_school_id, array['owner', 'admin']) then
    raise exception 'Só o dono ou um administrador pode exportar os dados da escola.'
      using errcode = '42501';
  end if;

  v_today := public.school_today(p_school_id);
  v_month := public.month_start(v_today);

  with st as materialized (
    select s.id, s.name, s.guardian_id, s.active, s.created_at
    from public.students s
    where s.school_id = p_school_id
  ),
  pd as materialized (
    select d.student_id, d.birth_date
    from public.student_personal_data d
    where d.school_id = p_school_id
  ),
  gu as materialized (
    select g.id, g.name, g.phone, g.email
    from public.guardians g
    where g.school_id = p_school_id
  ),
  cg as materialized (
    select c.id, c.name, c.weekdays, c.start_time, c.end_time, c.category, c.capacity, c.active
    from public.class_groups c
    where c.school_id = p_school_id
  ),
  en as materialized (
    select e.student_id, e.class_group_id
    from public.enrollments e
    where e.school_id = p_school_id
      and e.end_date is null
  ),
  tp as materialized (
    select distinct on (p.student_id)
      p.student_id, p.amount_cents, p.due_day, p.discount_percent, p.discount_reason
    from public.tuition_plans p
    where p.school_id = p_school_id
      and p.start_month <= v_month
    order by p.student_id, p.start_month desc
  ),
  inv as materialized (
    select i.student_id, i.guardian_id, i.reference_month, i.due_date, i.amount_cents,
      i.status, i.method, i.paid_at, i.paid_amount_cents, i.cancelled_at
    from public.invoices i
    where i.school_id = p_school_id
  )
  select pg_catalog.jsonb_build_object(
    'today', v_today,
    'students', (
      select coalesce(pg_catalog.jsonb_agg(
        pg_catalog.jsonb_build_object(
          'id', st.id,
          'name', st.name,
          'guardian_id', st.guardian_id,
          'active', st.active,
          'created_at', st.created_at,
          'birth_date', pd.birth_date,
          'tuition_amount_cents', tp.amount_cents,
          'tuition_due_day', tp.due_day,
          'tuition_discount_percent', tp.discount_percent,
          'tuition_discount_reason', tp.discount_reason
        )
        order by st.name, st.id
      ), '[]'::jsonb)
      from st
      left join pd on pd.student_id = st.id
      left join tp on tp.student_id = st.id
    ),
    'guardians', (
      select coalesce(pg_catalog.jsonb_agg(
        pg_catalog.jsonb_build_object(
          'id', gu.id,
          'name', gu.name,
          'phone', gu.phone,
          'email', gu.email
        )
        order by gu.name, gu.id
      ), '[]'::jsonb)
      from gu
    ),
    'class_groups', (
      select coalesce(pg_catalog.jsonb_agg(
        pg_catalog.jsonb_build_object(
          'id', cg.id,
          'name', cg.name,
          'weekdays', cg.weekdays,
          'start_time', cg.start_time,
          'end_time', cg.end_time,
          'category', cg.category,
          'capacity', cg.capacity,
          'active', cg.active
        )
        order by cg.name, cg.id
      ), '[]'::jsonb)
      from cg
    ),
    'enrollments', (
      select coalesce(pg_catalog.jsonb_agg(
        pg_catalog.jsonb_build_object(
          'student_id', en.student_id,
          'class_group_id', en.class_group_id
        )
        order by en.student_id, en.class_group_id
      ), '[]'::jsonb)
      from en
    ),
    'invoices', (
      select coalesce(pg_catalog.jsonb_agg(
        pg_catalog.jsonb_build_object(
          'student_id', inv.student_id,
          'guardian_id', inv.guardian_id,
          'reference_month', inv.reference_month,
          'due_date', inv.due_date,
          'amount_cents', inv.amount_cents,
          'status', inv.status,
          'method', inv.method,
          'paid_at', inv.paid_at,
          'paid_amount_cents', inv.paid_amount_cents,
          'cancelled_at', inv.cancelled_at
        )
        order by inv.reference_month, inv.due_date, inv.student_id
      ), '[]'::jsonb)
      from inv
    )
  )
  into v_result;

  return v_result;
end;
$$;

revoke execute on function public.school_export(uuid) from public, anon;
grant execute on function public.school_export(uuid) to authenticated;
