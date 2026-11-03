-- Tarefa 2: escolas, membros e a base do isolamento por escola (RLS).
-- Ver "Isolamento por escola (RLS)" em docs/arquitetura.md.

-- ---------------------------------------------------------------------------
-- Tabelas
-- ---------------------------------------------------------------------------

create table public.schools (
  id uuid primary key default gen_random_uuid(),
  created_at timestamptz not null default now(),
  name text not null check (btrim(name) <> ''),
  -- CPF ou CNPJ, só dígitos. Opcional no início.
  document text check (document ~ '^[0-9]+$'),
  document_type text check (document_type in ('cpf', 'cnpj')),
  -- E.164 (+5511...)
  phone text not null check (phone ~ '^\+[1-9][0-9]{7,14}$'),
  city text,
  state text check (state ~ '^[A-Z]{2}$'),
  timezone text not null default 'America/Sao_Paulo',
  brand_color text check (brand_color ~ '^#[0-9A-Fa-f]{6}$'),
  logo_path text,
  -- Conta no provedor de pagamento. Só o sistema (service role) altera.
  payment_account_id text,
  constraint schools_document_type_required check (document is null or document_type is not null)
);

create table public.school_members (
  id uuid primary key default gen_random_uuid(),
  created_at timestamptz not null default now(),
  school_id uuid not null references public.schools on delete cascade,
  user_id uuid not null references auth.users on delete cascade,
  role text not null check (role in ('owner', 'admin', 'coach')),
  unique (school_id, user_id)
);

create index school_members_user_id_idx on public.school_members (user_id);

-- ---------------------------------------------------------------------------
-- Função auxiliar das políticas
-- ---------------------------------------------------------------------------

-- security definer: lê school_members sem passar pelo RLS da própria tabela
-- (evita recursão nas políticas de school_members).
create function public.is_member(sid uuid, roles text[] default array['owner', 'admin', 'coach'])
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1 from public.school_members m
    where m.school_id = sid and m.user_id = auth.uid() and m.role = any(roles)
  );
$$;

revoke execute on function public.is_member(uuid, text[]) from public, anon;
grant execute on function public.is_member(uuid, text[]) to authenticated, service_role;

-- ---------------------------------------------------------------------------
-- RLS: schools
-- ---------------------------------------------------------------------------

alter table public.schools enable row level security;

create policy schools_select on public.schools
  for select to authenticated
  using (public.is_member(id));

-- Na Fase 1, só o owner edita os dados da escola.
create policy schools_update on public.schools
  for update to authenticated
  using (public.is_member(id, array['owner']))
  with check (public.is_member(id, array['owner']));

-- Sem insert nem delete para o usuário: escola nasce por create_school.
grant select on public.schools to authenticated;
grant update (name, document, document_type, phone, city, state, timezone, brand_color, logo_path)
  on public.schools to authenticated;
grant select, insert, update, delete on public.schools to service_role;

-- ---------------------------------------------------------------------------
-- RLS: school_members
-- ---------------------------------------------------------------------------

alter table public.school_members enable row level security;

create policy school_members_select on public.school_members
  for select to authenticated
  using (public.is_member(school_id));

-- Só o owner gerencia membros.
create policy school_members_insert on public.school_members
  for insert to authenticated
  with check (public.is_member(school_id, array['owner']));

create policy school_members_update on public.school_members
  for update to authenticated
  using (public.is_member(school_id, array['owner']))
  with check (public.is_member(school_id, array['owner']));

create policy school_members_delete on public.school_members
  for delete to authenticated
  using (public.is_member(school_id, array['owner']));

-- update só do papel: não dá para mover um membro de escola nem trocar o usuário.
grant select, insert, delete on public.school_members to authenticated;
grant update (role) on public.school_members to authenticated;
grant select, insert, update, delete on public.school_members to service_role;

-- ---------------------------------------------------------------------------
-- A escola sempre tem pelo menos um owner
-- ---------------------------------------------------------------------------

-- Só vale para alterações de um usuário logado (auth.uid() não nulo).
-- Exclusões feitas pelo admin ou pela service role (ex.: apagar a escola ou o
-- usuário, com cascade em school_members) passam.
create function public.keep_last_owner()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if auth.uid() is null or old.role <> 'owner' then
    return coalesce(new, old);
  end if;

  if tg_op = 'UPDATE' and new.role = 'owner' and new.school_id = old.school_id then
    return new;
  end if;

  -- Escola sendo apagada (cascade): pode remover os membros.
  -- O "for update" serializa alterações simultâneas de owners da mesma escola.
  perform 1 from public.schools s where s.id = old.school_id for update;
  if not found then
    return coalesce(new, old);
  end if;

  if not exists (
    select 1 from public.school_members m
    where m.school_id = old.school_id and m.role = 'owner' and m.id <> old.id
  ) then
    raise exception 'A escola precisa ter pelo menos um dono. Adicione outro dono antes de remover este.'
      using errcode = 'P0001';
  end if;

  return coalesce(new, old);
end;
$$;

revoke execute on function public.keep_last_owner() from public, anon, authenticated;

create trigger school_members_keep_last_owner
  before update or delete on public.school_members
  for each row execute function public.keep_last_owner();

-- ---------------------------------------------------------------------------
-- create_school: cria a escola e torna o usuário owner, na mesma transação
-- ---------------------------------------------------------------------------

create function public.create_school(
  p_name text,
  p_phone text,
  p_city text default null,
  p_state text default null
)
returns public.schools
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_user_id uuid := auth.uid();
  v_school public.schools;
begin
  if v_user_id is null then
    raise exception 'Entre na sua conta para criar a escola.'
      using errcode = '42501';
  end if;

  insert into public.schools (name, phone, city, state)
  values (p_name, p_phone, p_city, p_state)
  returning * into v_school;

  insert into public.school_members (school_id, user_id, role)
  values (v_school.id, v_user_id, 'owner');

  return v_school;
end;
$$;

revoke execute on function public.create_school(text, text, text, text) from public, anon;
grant execute on function public.create_school(text, text, text, text) to authenticated;
