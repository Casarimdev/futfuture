-- Tarefa 9: mensalidade por aluno (tuition_plans) e cobranças do mês (invoices).
-- Ver "Mensalidades e cobranças" e "Isolamento por escola (RLS)" em docs/arquitetura.md.
--
-- tuition_plans guarda versões: uma linha por aluno e mês de início. Vale no mês M a versão com
-- o maior start_month <= M. Valor com desconto, vencimento e quem recebe cobrança são calculados
-- em packages/shared/src/tuition.ts (funções puras), pelo job generate-monthly-invoices.
--
-- Só owner e admin leem as duas tabelas. Ninguém escreve direto: mensalidade só pelas funções
-- security definer abaixo; cobrança só pela service role (jobs), conferida pelos gatilhos.
-- Uma mensalidade por aluno e mês: unique (student_id, reference_month).
--
-- Nenhuma mensagem de erro daqui leva valor digitado.

-- ===========================================================================
-- 1. Importação de mensalidades no registro de importações
-- ===========================================================================

alter table public.imports drop constraint imports_kind_check;
alter table public.imports
  add constraint imports_kind_check check (kind in ('students', 'tuition'));

-- ===========================================================================
-- 2. Mês
-- ===========================================================================

-- Primeiro dia do mês da data. Aritmética de date (date_trunc passaria por timestamptz e pelo fuso).
create function public.month_start(p_date date)
returns date
language sql
immutable
parallel safe
set search_path = ''
as $$
  select p_date - (pg_catalog.date_part('day', p_date)::integer - 1);
$$;

revoke execute on function public.month_start(date) from public, anon;
grant execute on function public.month_start(date) to authenticated, service_role;

-- ===========================================================================
-- 3. Tabelas
-- ===========================================================================

create table public.tuition_plans (
  id uuid primary key default gen_random_uuid(),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  school_id uuid not null references public.schools on delete cascade,
  student_id uuid not null,
  -- Mês a partir do qual esta versão vale (sempre dia 1).
  start_month date not null
    constraint tuition_plans_start_month_day_1 check (extract(day from start_month) = 1),
  -- Centavos, inteiro. De R$ 1,00 a R$ 10.000,00.
  amount_cents integer not null
    constraint tuition_plans_amount_range check (amount_cents between 100 and 1000000),
  -- 1 a 31; em mês mais curto vence no último dia (packages/shared, dueDateFor).
  due_day smallint not null
    constraint tuition_plans_due_day_range check (due_day between 1 and 31),
  discount_percent smallint not null default 0
    constraint tuition_plans_discount_range check (discount_percent between 0 and 100),
  discount_reason text
    constraint tuition_plans_discount_reason_values
    check (discount_reason in ('sibling', 'scholarship', 'other')),
  created_by uuid default auth.uid() references auth.users on delete set null,
  -- Motivo só com desconto, e todo desconto tem motivo.
  constraint tuition_plans_discount_reason_required
    check ((discount_percent = 0) = (discount_reason is null)),
  constraint tuition_plans_student_month_key unique (student_id, start_month),
  constraint tuition_plans_id_school_id_key unique (id, school_id),
  constraint tuition_plans_student_fkey foreign key (student_id, school_id)
    references public.students (id, school_id)
);

create index tuition_plans_school_id_idx on public.tuition_plans (school_id);

create table public.invoices (
  id uuid primary key default gen_random_uuid(),
  created_at timestamptz not null default now(),
  school_id uuid not null references public.schools on delete cascade,
  student_id uuid not null,
  -- Responsável do aluno quando a cobrança nasceu (o gatilho confere).
  guardian_id uuid not null,
  -- Versão da mensalidade que gerou a cobrança.
  tuition_plan_id uuid not null,
  reference_month date not null
    constraint invoices_reference_month_day_1 check (extract(day from reference_month) = 1),
  -- Valor já com desconto, em centavos. Bolsa integral não gera cobrança.
  amount_cents integer not null
    constraint invoices_amount_range check (amount_cents between 1 and 1000000),
  due_date date not null,
  status text not null default 'pending'
    constraint invoices_status_values
    check (status in ('pending', 'overdue', 'paid', 'paid_manual', 'cancelled')),
  -- Preenchidos nas tarefas 10 e 11. Nesta tarefa ficam nulos.
  method text
    constraint invoices_method_values check (method in ('pix_automatic', 'pix', 'manual')),
  provider text constraint invoices_provider_format check (provider ~ '^[a-z_]{1,40}$'),
  provider_charge_id text
    constraint invoices_provider_charge_id_length check (char_length(provider_charge_id) between 1 and 200),
  paid_at timestamptz,
  paid_amount_cents integer constraint invoices_paid_amount_positive check (paid_amount_cents > 0),
  constraint invoices_due_date_in_month
    check (due_date >= reference_month and due_date < reference_month + interval '1 month'),
  -- Paga (pelo provedor ou por fora) se e só se tem data e valor pagos.
  constraint invoices_paid_fields check (
    (status in ('paid', 'paid_manual')) = (paid_at is not null and paid_amount_cents is not null)
  ),
  constraint invoices_provider_charge_needs_provider
    check (provider_charge_id is null or provider is not null),
  -- A trava da geração: uma mensalidade por aluno e mês, qualquer que seja o caminho.
  constraint invoices_student_month_key unique (student_id, reference_month),
  constraint invoices_student_fkey foreign key (student_id, school_id)
    references public.students (id, school_id),
  constraint invoices_guardian_fkey foreign key (guardian_id, school_id)
    references public.guardians (id, school_id),
  constraint invoices_tuition_plan_fkey foreign key (tuition_plan_id, school_id)
    references public.tuition_plans (id, school_id)
);

create index invoices_school_month_idx on public.invoices (school_id, reference_month);
create index invoices_pending_due_idx on public.invoices (school_id, due_date)
  where status = 'pending';
create index invoices_tuition_plan_id_idx on public.invoices (tuition_plan_id);

-- ===========================================================================
-- 4. Gatilhos
-- ===========================================================================

-- Cobrança nova: aluno ativo, responsável atual do aluno, a versão da mensalidade que vale no
-- mês (do próprio aluno, sem outra mais nova até o mês), valor igual ao da versão com o
-- desconto, e nasce pendente. "for share" faz uma inativação ou uma mudança de mensalidade em
-- andamento terminar antes (apply_tuition_plan trava o aluno com for no key update).
create function public.invoices_check_insert()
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
      -- (packages/shared/test/fixtures/discount-cases.json).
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

revoke execute on function public.invoices_check_insert() from public, anon, authenticated;

create trigger invoices_check_insert
  before insert on public.invoices
  for each row execute function public.invoices_check_insert();

-- Depois de criada, a cobrança não muda de aluno, responsável, mês, valor nem vencimento, e o
-- status só anda pelo desenho da arquitetura. Paga ou cancelada não muda mais.
create function public.invoices_guard_update()
returns trigger
language plpgsql
security invoker
set search_path = ''
as $$
begin
  if old.status in ('paid', 'paid_manual', 'cancelled') then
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
  if new.status is distinct from old.status and not (
    (old.status = 'pending' and new.status in ('overdue', 'paid', 'paid_manual', 'cancelled'))
    or (old.status = 'overdue' and new.status in ('paid', 'paid_manual', 'cancelled'))
  ) then
    raise exception 'Essa mudança de situação da cobrança não é permitida.'
      using errcode = 'P0001', hint = 'invoice_status_transition';
  end if;
  return new;
end;
$$;

revoke execute on function public.invoices_guard_update() from public, anon, authenticated;

create trigger invoices_guard_update
  before update on public.invoices
  for each row execute function public.invoices_guard_update();

-- Versão que já gerou cobrança não muda (a mudança vira versão nova no mês seguinte). Apagar já
-- é barrado pela FK de invoices.
create function public.tuition_plans_guard_update()
returns trigger
language plpgsql
security invoker
set search_path = ''
as $$
begin
  if exists (select 1 from public.invoices i where i.tuition_plan_id = old.id) then
    raise exception 'Esta mensalidade já foi cobrada; a mudança vale a partir do mês seguinte.'
      using errcode = 'P0001', hint = 'tuition_plan_billed';
  end if;
  if (new.school_id, new.student_id) is distinct from (old.school_id, old.student_id) then
    raise exception 'A mensalidade não muda de aluno.'
      using errcode = 'P0001', hint = 'tuition_plan_immutable';
  end if;
  return new;
end;
$$;

revoke execute on function public.tuition_plans_guard_update() from public, anon, authenticated;

create trigger tuition_plans_guard_update
  before update on public.tuition_plans
  for each row execute function public.tuition_plans_guard_update();

-- ===========================================================================
-- 5. RLS e grants
-- ===========================================================================

alter table public.tuition_plans enable row level security;
alter table public.invoices enable row level security;

-- Só owner e admin leem. Sem política de escrita para authenticated.
create policy tuition_plans_select on public.tuition_plans
  for select to authenticated
  using (public.is_member(school_id, array['owner', 'admin']));

create policy invoices_select on public.invoices
  for select to authenticated
  using (public.is_member(school_id, array['owner', 'admin']));

grant select on public.tuition_plans to authenticated;
grant select on public.invoices to authenticated;
-- A service role prepara versões nos testes (mês passado) e lê nos jobs.
grant select, insert, update, delete on public.tuition_plans to service_role;
-- Cobrança não se apaga (o cascade de schools apaga pela FK, sem precisar de grant).
grant select, insert, update on public.invoices to service_role;

-- ===========================================================================
-- 6. Funções internas (sem execute para o app; chamadas pelas security definer)
-- ===========================================================================

-- Aluno que o usuário pode configurar. Quem não é da escola recebe "não encontrado" (não
-- descobre que o aluno existe); o coach da escola recebe 42501.
create function public.tuition_student_for_edit(p_student_id uuid)
returns public.students
language plpgsql
stable
security invoker
set search_path = ''
as $$
declare
  v_student public.students;
begin
  if auth.uid() is null then
    raise exception 'Entre de novo para continuar.' using errcode = '42501';
  end if;
  select * into v_student from public.students s where s.id = p_student_id;
  if v_student.id is null or not public.is_member(v_student.school_id) then
    raise exception 'Não encontramos esse aluno.'
      using errcode = 'P0002', hint = 'student_not_found';
  end if;
  if not public.is_member(v_student.school_id, array['owner', 'admin']) then
    raise exception 'Só o dono ou um administrador pode mexer nas mensalidades.'
      using errcode = '42501';
  end if;
  return v_student;
end;
$$;

revoke execute on function public.tuition_student_for_edit(uuid) from public, anon, authenticated;

-- Grava a mensalidade de um aluno pela regra do mês de início (a mesma de tuitionStartRule em
-- packages/shared/src/tuition.ts):
--   - a versão que vale neste mês já foi cobrada (começou antes deste mês, ou já há cobrança
--     deste mês): a mudança vale a partir do mês seguinte, e p_start_month é ignorado;
--   - se não: p_start_month tem de ser este mês ou o próximo, e as versões que ainda não valeram
--     (deste mês em diante) dão lugar à escolhida.
create function public.apply_tuition_plan(
  p_student_id uuid,
  p_amount_cents integer,
  p_due_day integer,
  p_discount_percent integer,
  p_discount_reason text,
  p_start_month date
)
returns public.tuition_plans
language plpgsql
security invoker
set search_path = ''
as $$
declare
  v_school_id uuid;
  v_active boolean;
  v_current date;
  v_next date;
  v_covering public.tuition_plans;
  v_billed boolean;
  v_target date;
  v_plan public.tuition_plans;
begin
  if p_amount_cents is null or p_amount_cents not between 100 and 1000000 then
    raise exception 'A mensalidade precisa ser de R$ 1,00 a R$ 10.000,00.'
      using errcode = '22023', hint = 'tuition_amount_invalid';
  end if;
  if p_due_day is null or p_due_day not between 1 and 31 then
    raise exception 'O dia do vencimento precisa ser de 1 a 31.'
      using errcode = '22023', hint = 'tuition_due_day_invalid';
  end if;
  if p_discount_percent is null or p_discount_percent not between 0 and 100 then
    raise exception 'O desconto precisa ser de 0 a 100 por cento.'
      using errcode = '22023', hint = 'tuition_discount_invalid';
  end if;
  if (p_discount_percent = 0) <> (p_discount_reason is null)
    or p_discount_reason not in ('sibling', 'scholarship', 'other')
  then
    raise exception 'Escolha o motivo do desconto.'
      using errcode = '22023', hint = 'tuition_discount_reason_invalid';
  end if;

  -- Uma mudança por aluno por vez, e a geração da cobrança dele espera (gatilho de invoices).
  select s.school_id, s.active into v_school_id, v_active
  from public.students s
  where s.id = p_student_id
  for no key update;
  if v_active is not true then
    raise exception 'Este aluno está inativo. Reative o aluno para definir a mensalidade.'
      using errcode = 'P0001', hint = 'student_inactive';
  end if;

  v_current := public.month_start(public.school_today(v_school_id));
  v_next := (v_current + interval '1 month')::date;

  select * into v_covering
  from public.tuition_plans p
  where p.student_id = p_student_id and p.start_month <= v_current
  order by p.start_month desc
  limit 1;

  v_billed := v_covering.id is not null and (
    v_covering.start_month < v_current
    or exists (
      select 1 from public.invoices i
      where i.student_id = p_student_id and i.reference_month = v_current
    )
  );

  if v_billed then
    v_target := v_next;
  elsif p_start_month = v_current or p_start_month = v_next then
    v_target := p_start_month;
  else
    raise exception 'Escolha o mês em que a cobrança começa.'
      using errcode = '22023', hint = 'tuition_start_month_invalid';
  end if;

  if not v_billed then
    delete from public.tuition_plans p
    where p.student_id = p_student_id
      and p.start_month >= v_current
      and p.start_month <> v_target;
  end if;

  insert into public.tuition_plans (
    school_id, student_id, start_month, amount_cents, due_day, discount_percent, discount_reason
  )
  values (
    v_school_id, p_student_id, v_target, p_amount_cents, p_due_day, p_discount_percent,
    p_discount_reason
  )
  on conflict (student_id, start_month) do update
    set amount_cents = excluded.amount_cents,
        due_day = excluded.due_day,
        discount_percent = excluded.discount_percent,
        discount_reason = excluded.discount_reason,
        updated_at = pg_catalog.now()
  returning * into v_plan;

  return v_plan;
end;
$$;

revoke execute on function public.apply_tuition_plan(uuid, integer, integer, integer, text, date)
  from public, anon, authenticated;

-- ===========================================================================
-- 7. Funções do app (security definer: o usuário não tem escrita nas tabelas)
-- ===========================================================================

-- Mensalidade de um aluno.
create function public.set_tuition_plan(
  p_student_id uuid,
  p_amount_cents integer,
  p_due_day integer,
  p_discount_percent integer default 0,
  p_discount_reason text default null,
  p_start_month date default null
)
returns public.tuition_plans
language plpgsql
security definer
set search_path = ''
as $$
begin
  perform public.tuition_student_for_edit(p_student_id);
  return public.apply_tuition_plan(
    p_student_id, p_amount_cents, p_due_day, p_discount_percent, p_discount_reason, p_start_month
  );
end;
$$;

revoke execute on function public.set_tuition_plan(uuid, integer, integer, integer, text, date)
  from public, anon;
grant execute on function public.set_tuition_plan(uuid, integer, integer, integer, text, date)
  to authenticated;

-- "Aplicar o mesmo valor para a turma inteira": alunos ativos com matrícula aberta na turma.
-- Cada um mantém o desconto que já tinha (da versão mais recente). Tudo ou nada.
-- Devolve {students, from_current_month, from_next_month}.
create function public.set_class_group_tuition(
  p_class_group_id uuid,
  p_amount_cents integer,
  p_due_day integer,
  p_start_month date default null
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_school_id uuid;
  v_student_id uuid;
  v_last public.tuition_plans;
  v_plan public.tuition_plans;
  v_current date;
  v_total integer := 0;
  v_from_current integer := 0;
begin
  if auth.uid() is null then
    raise exception 'Entre de novo para continuar.' using errcode = '42501';
  end if;
  select c.school_id into v_school_id
  from public.class_groups c
  where c.id = p_class_group_id and c.active;
  if v_school_id is null or not public.is_member(v_school_id) then
    raise exception 'Não encontramos essa turma.'
      using errcode = 'P0002', hint = 'class_group_not_found';
  end if;
  if not public.is_member(v_school_id, array['owner', 'admin']) then
    raise exception 'Só o dono ou um administrador pode mexer nas mensalidades.'
      using errcode = '42501';
  end if;

  v_current := public.month_start(public.school_today(v_school_id));

  for v_student_id in
    select e.student_id
    from public.enrollments e
    join public.students s on s.id = e.student_id and s.school_id = e.school_id
    where e.class_group_id = p_class_group_id
      and e.school_id = v_school_id
      and e.end_date is null
      and s.active
    order by e.student_id
  loop
    v_last := null;
    select * into v_last
    from public.tuition_plans p
    where p.student_id = v_student_id
    order by p.start_month desc
    limit 1;

    v_plan := public.apply_tuition_plan(
      v_student_id,
      p_amount_cents,
      p_due_day,
      coalesce(v_last.discount_percent, 0),
      v_last.discount_reason,
      p_start_month
    );
    v_total := v_total + 1;
    if v_plan.start_month = v_current then
      v_from_current := v_from_current + 1;
    end if;
  end loop;

  if v_total = 0 then
    raise exception 'Esta turma não tem alunos ativos.'
      using errcode = 'P0001', hint = 'class_group_empty';
  end if;

  return pg_catalog.jsonb_build_object(
    'students', v_total,
    'from_current_month', v_from_current,
    'from_next_month', v_total - v_from_current
  );
end;
$$;

revoke execute on function public.set_class_group_tuition(uuid, integer, integer, date)
  from public, anon;
grant execute on function public.set_class_group_tuition(uuid, integer, integer, date)
  to authenticated;

-- Importação dos valores de mensalidade (parser da tarefa 8, só .xlsx e CSV).
-- p_rows: array de {line, name, guardian_phone, amount_cents}, já validadas pela API.
-- p_rejected: array de {line, code} das linhas que ficaram com erro na prévia.
-- O aluno é casado pelo nome (normalize_person_name) e pelo telefone do responsável. Mantém o
-- dia de vencimento e o desconto de quem já tem mensalidade; quem não tem usa p_due_day.
-- p_start_month: escolha do dono para quem pode começar este mês ou no próximo.
-- Devolve {import_id, results: [{line, status, code?}]}, status updated, unchanged (mesmo valor
-- da versão mais recente) ou error. Cada linha num ponto de salvamento próprio.
create function public.import_tuition_plans(
  p_school_id uuid,
  p_source text,
  p_rows jsonb,
  p_rejected jsonb default '[]',
  p_due_day integer default null,
  p_start_month date default null
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_total integer;
  v_row jsonb;
  v_line integer;
  v_status text;
  v_code text;
  v_state text;
  v_hint text;
  v_student_ids uuid[];
  v_last public.tuition_plans;
  v_ok integer := 0;
  v_skipped integer := 0;
  v_results jsonb := '[]';
  v_errors jsonb := coalesce(p_rejected, '[]');
  v_import_id uuid;
begin
  if auth.uid() is null or not public.is_member(p_school_id, array['owner', 'admin']) then
    raise exception 'Só o dono ou um administrador pode importar mensalidades.'
      using errcode = '42501';
  end if;

  if p_source is null or p_source not in ('csv', 'xlsx')
    or pg_catalog.jsonb_typeof(p_rows) is distinct from 'array'
    or not public.is_import_errors(v_errors)
    or exists (
      select 1
      from pg_catalog.jsonb_array_elements(p_rows) as r(item)
      where pg_catalog.jsonb_typeof(r.item) <> 'object'
        or pg_catalog.jsonb_typeof(r.item -> 'line') is distinct from 'number'
        or (r.item ->> 'line') !~ '^[1-9][0-9]{0,6}$'
        or pg_catalog.jsonb_typeof(r.item -> 'name') is distinct from 'string'
        or pg_catalog.jsonb_typeof(r.item -> 'guardian_phone') is distinct from 'string'
        or pg_catalog.jsonb_typeof(r.item -> 'amount_cents') is distinct from 'number'
        or (r.item ->> 'amount_cents') !~ '^[1-9][0-9]{0,8}$'
    )
  then
    raise exception 'A importação veio num formato que não reconhecemos.'
      using errcode = '22023', hint = 'import_invalid';
  end if;

  v_total := pg_catalog.jsonb_array_length(p_rows) + pg_catalog.jsonb_array_length(v_errors);
  if v_total = 0 then
    raise exception 'Nenhuma linha para importar.'
      using errcode = '22023', hint = 'import_empty';
  end if;
  if v_total > 500 then
    raise exception 'O limite é de 500 linhas por importação.'
      using errcode = '22023', hint = 'import_too_many_rows';
  end if;
  if (
    select pg_catalog.count(distinct l.line)
    from (
      select (r.item ->> 'line')::integer as line from pg_catalog.jsonb_array_elements(p_rows) as r(item)
      union all
      select (e.item ->> 'line')::integer from pg_catalog.jsonb_array_elements(v_errors) as e(item)
    ) as l
  ) <> v_total then
    raise exception 'A importação veio num formato que não reconhecemos.'
      using errcode = '22023', hint = 'import_invalid';
  end if;

  perform pg_catalog.pg_advisory_xact_lock(
    pg_catalog.hashtext('import_tuition_plans'),
    pg_catalog.hashtext(p_school_id::text)
  );

  for v_row in select r.item from pg_catalog.jsonb_array_elements(p_rows) as r(item) loop
    v_line := (v_row ->> 'line')::integer;
    v_code := null;

    begin
      select pg_catalog.array_agg(s.id) into v_student_ids
      from public.students s
      join public.guardians g on g.id = s.guardian_id and g.school_id = s.school_id
      where s.school_id = p_school_id
        and g.phone = v_row ->> 'guardian_phone'
        and public.normalize_person_name(s.name) = public.normalize_person_name(v_row ->> 'name');

      if v_student_ids is null then
        raise exception 'Aluno não encontrado.' using errcode = 'P0002', hint = 'student_not_found';
      end if;
      if pg_catalog.cardinality(v_student_ids) > 1 then
        raise exception 'Mais de um aluno com esse nome e telefone.'
          using errcode = 'P0001', hint = 'student_ambiguous';
      end if;

      v_last := null;
      select * into v_last
      from public.tuition_plans p
      where p.student_id = v_student_ids[1]
      order by p.start_month desc
      limit 1;

      if v_last.id is not null and v_last.amount_cents = (v_row ->> 'amount_cents')::integer then
        v_status := 'unchanged';
      else
        perform public.apply_tuition_plan(
          v_student_ids[1],
          (v_row ->> 'amount_cents')::integer,
          coalesce(v_last.due_day::integer, p_due_day),
          coalesce(v_last.discount_percent::integer, 0),
          v_last.discount_reason,
          p_start_month
        );
        v_status := 'updated';
      end if;
    exception
      when others then
        -- Só SQLSTATE e hint (códigos fixos). message e detail não são lidos.
        get stacked diagnostics v_state = returned_sqlstate, v_hint = pg_exception_hint;
        v_status := 'error';
        v_code := case
          when v_hint ~ '^[a-z_]{1,40}$' then v_hint
          when v_state = '42501' then 'permission_denied'
          when v_state in ('23502', '23514', '22P02', '22003', '22023') then 'invalid_data'
          else 'unknown'
        end;
    end;

    if v_status = 'updated' then
      v_ok := v_ok + 1;
    elsif v_status = 'unchanged' then
      v_skipped := v_skipped + 1;
    else
      v_errors := v_errors || pg_catalog.jsonb_build_array(
        pg_catalog.jsonb_build_object('line', v_line, 'code', v_code)
      );
    end if;

    v_results := v_results || pg_catalog.jsonb_build_array(
      pg_catalog.jsonb_strip_nulls(
        pg_catalog.jsonb_build_object('line', v_line, 'status', v_status, 'code', v_code)
      )
    );
  end loop;

  select coalesce(pg_catalog.jsonb_agg(e.item order by (e.item ->> 'line')::integer), '[]')
  into v_errors
  from pg_catalog.jsonb_array_elements(v_errors) as e(item);

  insert into public.imports (
    school_id, kind, source, rows_total, rows_ok, rows_skipped, rows_error, errors
  )
  values (
    p_school_id, 'tuition', p_source, v_total, v_ok, v_skipped, v_total - v_ok - v_skipped, v_errors
  )
  returning id into v_import_id;

  return pg_catalog.jsonb_build_object('import_id', v_import_id, 'results', v_results);
end;
$$;

revoke execute on function public.import_tuition_plans(uuid, text, jsonb, jsonb, integer, date)
  from public, anon;
grant execute on function public.import_tuition_plans(uuid, text, jsonb, jsonb, integer, date)
  to authenticated;
