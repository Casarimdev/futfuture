-- Tarefa 6: turmas da escola.
-- Ver "Turmas, alunos e responsáveis" e "Isolamento por escola (RLS)" em docs/arquitetura.md.
--
-- Turma não se apaga pelo app: se arquiva (active = false). Matrículas e chamadas vão apontar
-- para ela (tarefas 7 e 15) e o histórico não pode sumir.

-- ---------------------------------------------------------------------------
-- Dias da semana válidos
-- ---------------------------------------------------------------------------

-- O check de uma tabela não aceita subconsulta; a regra fica nesta função.
-- Válido: uma dimensão, de 1 a 7 dias, sem nulos, sem repetidos, todos de 0 (domingo) a 6 (sábado).
-- O coalesce garante false (e não null, que o check deixaria passar) para o array vazio.
create function public.is_valid_weekdays(days smallint[])
returns boolean
language sql
immutable
set search_path = ''
as $$
  select coalesce(
    pg_catalog.array_ndims(days) = 1
      and pg_catalog.cardinality(days) between 1 and 7
      and pg_catalog.array_position(days, null) is null
      and days operator(pg_catalog.<@) array[0, 1, 2, 3, 4, 5, 6]::smallint[]
      and (select pg_catalog.count(distinct d) from pg_catalog.unnest(days) as d)
        = pg_catalog.cardinality(days),
    false
  );
$$;

-- Quem grava na tabela executa o check: precisa poder chamar a função.
revoke execute on function public.is_valid_weekdays(smallint[]) from public, anon;
grant execute on function public.is_valid_weekdays(smallint[]) to authenticated, service_role;

-- ---------------------------------------------------------------------------
-- Tabela
-- ---------------------------------------------------------------------------

create table public.class_groups (
  id uuid primary key default gen_random_uuid(),
  created_at timestamptz not null default now(),
  school_id uuid not null references public.schools on delete cascade,
  name text not null check (btrim(name) <> '' and char_length(name) <= 80),
  -- 0 = domingo ... 6 = sábado
  weekdays smallint[] not null check (public.is_valid_weekdays(weekdays)),
  -- Hora do relógio da escola (schools.timezone), sem fuso.
  start_time time not null,
  end_time time not null,
  -- Texto livre (ex.: Sub-9). Nunca obrigatório.
  category text check (category is null or btrim(category) <> ''),
  capacity integer check (capacity is null or capacity between 1 and 999),
  active boolean not null default true,
  constraint class_groups_end_after_start check (end_time > start_time)
);

create index class_groups_school_id_idx on public.class_groups (school_id);

-- ---------------------------------------------------------------------------
-- RLS
-- ---------------------------------------------------------------------------

alter table public.class_groups enable row level security;

-- Todo membro vê as turmas da escola (na Fase 1 o coach vê todas).
create policy class_groups_select on public.class_groups
  for select to authenticated
  using (public.is_member(school_id));

-- Só owner e admin cadastram e editam turmas.
create policy class_groups_insert on public.class_groups
  for insert to authenticated
  with check (public.is_member(school_id, array['owner', 'admin']));

create policy class_groups_update on public.class_groups
  for update to authenticated
  using (public.is_member(school_id, array['owner', 'admin']))
  with check (public.is_member(school_id, array['owner', 'admin']));

-- Sem política nem grant de delete: arquivar é update de active.
-- Grants por coluna: o usuário não escolhe id nem created_at, e não move turma de escola.
grant select on public.class_groups to authenticated;
grant insert (school_id, name, weekdays, start_time, end_time, category, capacity, active)
  on public.class_groups to authenticated;
grant update (name, weekdays, start_time, end_time, category, capacity, active)
  on public.class_groups to authenticated;
grant select, insert, update, delete on public.class_groups to service_role;
