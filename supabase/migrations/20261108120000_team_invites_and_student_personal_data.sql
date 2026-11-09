-- Tarefa 24: equipe (convite por link para treinador e administrador) e dados pessoais do aluno
-- fora do alcance do coach.
-- Ver "Equipe e convites" e "Turmas, alunos e responsáveis" em docs/arquitetura.md.
--
-- 1. student_personal_data: data de nascimento, CPF e observações do aluno saem de students
--    para uma tabela que só owner e admin leem. O coach continua lendo students (id, nome,
--    responsável por id, ativo), que é o que a chamada precisa.
-- 2. school_invites: convite de uso único, com validade de 7 dias, guardado só pelo hash do
--    token. Criar, cancelar, ver e aceitar passam por funções; o usuário não escreve na tabela.
-- 3. school_members: membro só nasce por create_school ou accept_school_invite (o insert direto
--    sai); o owner troca papel só entre admin e coach.
--
-- Nenhuma mensagem de erro daqui leva token, e-mail, CPF ou data.

-- ===========================================================================
-- 1. Dados pessoais do aluno
-- ===========================================================================

create table public.student_personal_data (
  student_id uuid primary key,
  created_at timestamptz not null default now(),
  school_id uuid not null references public.schools on delete cascade,
  -- Opcional. "Não no futuro" fica no formulário (o check não pode usar a data de hoje).
  birth_date date check (birth_date >= '1900-01-01'),
  -- CPF, só dígitos. Opcional.
  document text check (document ~ '^[0-9]{11}$'),
  -- Sem campo na tela por enquanto. Dados médicos não vão aqui (Fase 2, tabela restrita).
  notes text check (char_length(notes) <= 1000),
  -- Mesma escola do aluno (como as outras FKs compostas; no action, checado no fim do comando).
  constraint student_personal_data_student_fkey foreign key (student_id, school_id)
    references public.students (id, school_id)
);

create index student_personal_data_school_id_idx on public.student_personal_data (school_id);

alter table public.student_personal_data enable row level security;

-- Só owner e admin, em tudo. Sem delete: o aluno não se apaga, se inativa.
create policy student_personal_data_select on public.student_personal_data
  for select to authenticated
  using (public.is_member(school_id, array['owner', 'admin']));

create policy student_personal_data_insert on public.student_personal_data
  for insert to authenticated
  with check (public.is_member(school_id, array['owner', 'admin']));

create policy student_personal_data_update on public.student_personal_data
  for update to authenticated
  using (public.is_member(school_id, array['owner', 'admin']))
  with check (public.is_member(school_id, array['owner', 'admin']));

-- Ninguém escolhe created_at nem muda o aluno ou a escola de uma linha.
grant select on public.student_personal_data to authenticated;
grant insert (student_id, school_id, birth_date, document, notes)
  on public.student_personal_data to authenticated;
grant update (birth_date, document, notes) on public.student_personal_data to authenticated;
grant select, insert, update, delete on public.student_personal_data to service_role;

-- Cópia, conferência e remoção das colunas na mesma transação (a migração inteira): se a
-- conferência falhar, nada acontece, nem o drop.
insert into public.student_personal_data (student_id, school_id, birth_date, document, notes)
select s.id, s.school_id, s.birth_date, s.document, s.notes
from public.students s
where s.birth_date is not null or s.document is not null or s.notes is not null;

do $$
declare
  v_before record;
  v_after record;
  v_mismatch integer;
begin
  select
    pg_catalog.count(*) filter (where s.birth_date is not null) as birth_date,
    pg_catalog.count(*) filter (where s.document is not null) as document,
    pg_catalog.count(*) filter (where s.notes is not null) as notes
  into v_before
  from public.students s;

  select
    pg_catalog.count(*) filter (where p.birth_date is not null) as birth_date,
    pg_catalog.count(*) filter (where p.document is not null) as document,
    pg_catalog.count(*) filter (where p.notes is not null) as notes
  into v_after
  from public.student_personal_data p;

  -- Valor a valor: cada aluno tem na tabela nova exatamente o que tinha em students.
  select pg_catalog.count(*) into v_mismatch
  from public.students s
  left join public.student_personal_data p on p.student_id = s.id
  where s.birth_date is distinct from p.birth_date
    or s.document is distinct from p.document
    or s.notes is distinct from p.notes
    or (p.student_id is not null and p.school_id <> s.school_id);

  -- Só contagens na mensagem, nunca valores.
  if v_before.birth_date <> v_after.birth_date
    or v_before.document <> v_after.document
    or v_before.notes <> v_after.notes
    or v_mismatch <> 0
  then
    raise exception 'Cópia dos dados pessoais não confere (antes: % / % / %; depois: % / % / %; diferenças: %).',
      v_before.birth_date, v_before.document, v_before.notes,
      v_after.birth_date, v_after.document, v_after.notes, v_mismatch;
  end if;
end;
$$;

-- Os grants por coluna de students que citavam estas colunas somem junto.
alter table public.students
  drop column birth_date,
  drop column document,
  drop column notes;

-- create_student: mesma assinatura e retorno (o row type de students, agora sem os dados
-- pessoais). Os dados pessoais vão para student_personal_data, só se algum vier preenchido.
-- create or replace com a mesma assinatura mantém os grants e revokes.
create or replace function public.create_student(
  p_school_id uuid,
  p_name text,
  p_guardian_name text,
  p_guardian_phone text,
  p_class_group_id uuid,
  p_birth_date date default null,
  p_document text default null,
  p_guardian_email text default null,
  p_guardian_document text default null
)
returns public.students
language plpgsql
security invoker
set search_path = ''
as $$
declare
  v_guardian_id uuid;
  v_student public.students;
begin
  if not public.is_member(p_school_id, array['owner', 'admin']) then
    raise exception 'Só o dono ou um administrador pode cadastrar alunos.'
      using errcode = '42501';
  end if;

  -- Telefone já cadastrado na escola: reaproveita o responsável sem mudar os dados dele.
  -- Um cadastro simultâneo com o mesmo telefone espera este terminar e cai no select abaixo.
  insert into public.guardians (school_id, name, phone, email, document)
  values (p_school_id, p_guardian_name, p_guardian_phone, p_guardian_email, p_guardian_document)
  on conflict (school_id, phone) do nothing
  returning id into v_guardian_id;

  if v_guardian_id is null then
    select g.id into strict v_guardian_id
    from public.guardians g
    where g.school_id = p_school_id and g.phone = p_guardian_phone;
  end if;

  insert into public.students (school_id, name, guardian_id)
  values (p_school_id, p_name, v_guardian_id)
  returning * into v_student;

  if p_birth_date is not null or p_document is not null then
    insert into public.student_personal_data (student_id, school_id, birth_date, document)
    values (v_student.id, p_school_id, p_birth_date, p_document);
  end if;

  if p_class_group_id is not null then
    perform public.open_enrollment(p_school_id, v_student.id, p_class_group_id);
  end if;

  return v_student;
end;
$$;

-- update_student: mesma assinatura e retorno. Os dados pessoais entram por upsert (o aluno
-- cadastrado sem eles ainda não tem linha). notes não é tocado (sem campo na tela).
create or replace function public.update_student(
  p_student_id uuid,
  p_name text,
  p_guardian_name text,
  p_guardian_phone text,
  p_birth_date date default null,
  p_document text default null,
  p_guardian_email text default null,
  p_guardian_document text default null
)
returns public.students
language plpgsql
security invoker
set search_path = ''
as $$
declare
  v_school_id uuid := public.student_school_for_edit(p_student_id);
  v_student public.students;
begin
  update public.students
  set name = p_name
  where id = p_student_id
  returning * into v_student;

  insert into public.student_personal_data (student_id, school_id, birth_date, document)
  values (p_student_id, v_school_id, p_birth_date, p_document)
  on conflict (student_id) do update
  set birth_date = excluded.birth_date, document = excluded.document;

  -- Confere antes para não depender do erro 23505, cujo detalhe traria o telefone.
  if exists (
    select 1 from public.guardians g
    where g.school_id = v_school_id
      and g.phone = p_guardian_phone
      and g.id <> v_student.guardian_id
  ) then
    raise exception 'Esse telefone já é de outro responsável da escola.'
      using errcode = 'P0001', hint = 'guardian_phone_taken';
  end if;

  begin
    update public.guardians
    set name = p_guardian_name,
        phone = p_guardian_phone,
        email = p_guardian_email,
        document = p_guardian_document
    where id = v_student.guardian_id;
  exception
    -- Outro cadastro levou o telefone entre a conferência e o update. A única unicidade
    -- alterável aqui é guardians (school_id, phone); a mensagem não leva o detalhe.
    when unique_violation then
      raise exception 'Esse telefone já é de outro responsável da escola.'
        using errcode = 'P0001', hint = 'guardian_phone_taken';
  end;

  return v_student;
end;
$$;

-- ===========================================================================
-- 2. Membros: só por create_school ou convite; owner troca só admin <-> coach
-- ===========================================================================

-- Sem insert direto: hoje o owner poderia pôr qualquer user_id na escola sem o consentimento da
-- pessoa (e, pela regra de uma escola por conta, travar a conta dela).
drop policy school_members_insert on public.school_members;
revoke insert on public.school_members from authenticated;

-- Troca de papel só entre admin e coach: linha de owner não muda pelo app e ninguém vira owner.
-- (A proteção do último owner continua no gatilho, para o delete.)
drop policy school_members_update on public.school_members;
create policy school_members_update on public.school_members
  for update to authenticated
  using (public.is_member(school_id, array['owner']) and role in ('admin', 'coach'))
  with check (public.is_member(school_id, array['owner']) and role in ('admin', 'coach'));

-- Lista da tela "Equipe": e-mail de cada membro (está em auth.users, que o app não lê).
-- security definer: lê auth.users; por isso confere o owner antes de tudo.
create function public.list_school_members(p_school_id uuid)
returns table (
  member_id uuid,
  role text,
  email text,
  created_at timestamptz,
  is_me boolean
)
language plpgsql
stable
security definer
set search_path = ''
as $$
begin
  if not public.is_member(p_school_id, array['owner']) then
    raise exception 'Só o dono da escola pode ver a equipe.'
      using errcode = '42501';
  end if;

  return query
  select m.id, m.role, u.email::text, m.created_at, m.user_id = auth.uid()
  from public.school_members m
  join auth.users u on u.id = m.user_id
  where m.school_id = p_school_id;
end;
$$;

revoke execute on function public.list_school_members(uuid) from public, anon;
grant execute on function public.list_school_members(uuid) to authenticated;

-- ===========================================================================
-- 3. Convites
-- ===========================================================================

-- gen_random_bytes. No Supabase já vem ligada no schema extensions; aqui fica explícito.
create extension if not exists pgcrypto with schema extensions;

create table public.school_invites (
  id uuid primary key default gen_random_uuid(),
  created_at timestamptz not null default now(),
  school_id uuid not null references public.schools on delete cascade,
  -- Convite nunca dá owner.
  role text not null check (role in ('admin', 'coach')),
  -- sha256 do token. O token em si só existe no link; aqui nunca.
  token_hash bytea not null unique check (pg_catalog.octet_length(token_hash) = 32),
  expires_at timestamptz not null,
  created_by uuid references auth.users on delete set null,
  accepted_at timestamptz,
  accepted_by uuid references auth.users on delete set null,
  revoked_at timestamptz,
  constraint school_invites_accepted_or_revoked check (accepted_at is null or revoked_at is null),
  -- accepted_by pode ficar nulo depois (usuário apagado); sem aceite, nunca tem quem aceitou.
  constraint school_invites_accepted_by_needs_accepted_at
    check (accepted_by is null or accepted_at is not null),
  constraint school_invites_expires_after_created check (expires_at > created_at)
);

create index school_invites_school_id_idx on public.school_invites (school_id);

alter table public.school_invites enable row level security;

-- Só o owner da escola lê os convites dela. Ninguém escreve direto: só pelas funções abaixo.
create policy school_invites_select on public.school_invites
  for select to authenticated
  using (public.is_member(school_id, array['owner']));

-- Select por coluna, sem token_hash: nem o owner lê o hash.
grant select (id, created_at, school_id, role, expires_at, created_by, accepted_at, accepted_by, revoked_at)
  on public.school_invites to authenticated;
grant select, insert, update, delete on public.school_invites to service_role;

-- Token: 32 bytes aleatórios em base64url sem "=" (43 caracteres). O hash é sobre o texto.
create function public.school_invite_token_hash(p_token text)
returns bytea
language sql
immutable
set search_path = ''
as $$
  select pg_catalog.sha256(pg_catalog.convert_to(p_token, 'UTF8'));
$$;

revoke execute on function public.school_invite_token_hash(text) from public, anon, authenticated;

-- Cria o convite e devolve o token uma vez só. Máximo de 20 pendentes por escola.
-- security definer: o usuário não tem insert em school_invites (não escolhe hash nem validade).
create function public.create_school_invite(p_school_id uuid, p_role text)
returns table (invite_id uuid, token text, expires_at timestamptz)
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_token text;
  v_invite public.school_invites;
begin
  if not public.is_member(p_school_id, array['owner']) then
    raise exception 'Só o dono da escola pode convidar pessoas para a equipe.'
      using errcode = '42501';
  end if;

  if p_role is null or p_role not in ('admin', 'coach') then
    raise exception 'Escolha treinador ou administrador.'
      using errcode = '22023', hint = 'invite_role_invalid';
  end if;

  -- Dois convites criados juntos não passam os dois do limite.
  perform pg_catalog.pg_advisory_xact_lock(
    pg_catalog.hashtext('create_school_invite'),
    pg_catalog.hashtext(p_school_id::text)
  );

  if (
    select pg_catalog.count(*)
    from public.school_invites i
    where i.school_id = p_school_id
      and i.accepted_at is null
      and i.revoked_at is null
      and i.expires_at > pg_catalog.now()
  ) >= 20 then
    raise exception 'A escola já tem 20 convites esperando resposta. Cancele algum antes de criar outro.'
      using errcode = 'P0001', hint = 'too_many_invites';
  end if;

  v_token := pg_catalog.rtrim(
    pg_catalog.translate(pg_catalog.encode(extensions.gen_random_bytes(32), 'base64'), '+/', '-_'),
    '='
  );

  insert into public.school_invites (school_id, role, token_hash, expires_at, created_by)
  values (
    p_school_id,
    p_role,
    public.school_invite_token_hash(v_token),
    pg_catalog.now() + interval '7 days',
    auth.uid()
  )
  returning * into v_invite;

  return query select v_invite.id, v_token, v_invite.expires_at;
end;
$$;

revoke execute on function public.create_school_invite(uuid, text) from public, anon;
grant execute on function public.create_school_invite(uuid, text) to authenticated;

-- Cancela um convite pendente. Cancelar de novo não dá erro; convite já usado, sim.
-- security definer: o usuário não tem update em school_invites (não "descancela" nem mexe na
-- validade).
create function public.revoke_school_invite(p_invite_id uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_invite public.school_invites;
begin
  select * into v_invite from public.school_invites i where i.id = p_invite_id for update;

  -- Convite de outra escola ou que não existe: o mesmo erro (não revela se o id existe).
  if v_invite.id is null or not public.is_member(v_invite.school_id, array['owner']) then
    raise exception 'Não encontramos esse convite.'
      using errcode = 'P0002', hint = 'invite_not_found';
  end if;

  if v_invite.accepted_at is not null then
    raise exception 'Este convite já foi usado. Para tirar a pessoa da equipe, remova o membro.'
      using errcode = 'P0001', hint = 'invite_used';
  end if;

  if v_invite.revoked_at is null then
    update public.school_invites set revoked_at = pg_catalog.now() where id = v_invite.id;
  end if;
end;
$$;

revoke execute on function public.revoke_school_invite(uuid) from public, anon;
grant execute on function public.revoke_school_invite(uuid) to authenticated;

-- Conferência comum à prévia e ao aceite. Devolve o convite ou lança o erro com hint fixo.
-- p_for_update: o aceite trava a linha do convite até o fim da transação.
-- Só chamada pelas funções abaixo (sem execute para o usuário).
create function public.school_invite_check(p_token text, p_for_update boolean)
returns public.school_invites
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_user_id uuid := auth.uid();
  v_invite public.school_invites;
begin
  if v_user_id is null then
    raise exception 'Entre na sua conta para aceitar o convite.'
      using errcode = '42501';
  end if;

  -- Formato conferido antes de qualquer leitura: 43 caracteres base64url.
  if p_token is null or p_token !~ '^[A-Za-z0-9_-]{43}$' then
    raise exception 'Não encontramos esse convite. Confira se o link veio inteiro ou peça um novo.'
      using errcode = 'P0002', hint = 'invite_not_found';
  end if;

  if p_for_update then
    select * into v_invite from public.school_invites i
    where i.token_hash = public.school_invite_token_hash(p_token)
    for update;
  else
    select * into v_invite from public.school_invites i
    where i.token_hash = public.school_invite_token_hash(p_token);
  end if;

  if v_invite.id is null then
    raise exception 'Não encontramos esse convite. Confira se o link veio inteiro ou peça um novo.'
      using errcode = 'P0002', hint = 'invite_not_found';
  end if;

  if v_invite.accepted_at is not null then
    -- Quem já aceitou este convite e continua na equipe: é o mesmo aceite (duplo toque).
    if v_invite.accepted_by = v_user_id and exists (
      select 1 from public.school_members m
      where m.school_id = v_invite.school_id and m.user_id = v_user_id
    ) then
      raise exception 'Você já faz parte desta equipe.'
        using errcode = 'P0001', hint = 'already_member';
    end if;
    raise exception 'Este convite já foi usado. Peça um novo ao dono da escola.'
      using errcode = 'P0001', hint = 'invite_used';
  end if;

  if v_invite.revoked_at is not null then
    raise exception 'Este convite foi cancelado. Peça um novo ao dono da escola.'
      using errcode = 'P0001', hint = 'invite_revoked';
  end if;

  if v_invite.expires_at <= pg_catalog.now() then
    raise exception 'Este convite venceu. Peça um novo ao dono da escola.'
      using errcode = 'P0001', hint = 'invite_expired';
  end if;

  if exists (
    select 1 from public.school_members m
    where m.school_id = v_invite.school_id and m.user_id = v_user_id
  ) then
    raise exception 'Você já faz parte desta equipe.'
      using errcode = 'P0001', hint = 'already_member';
  end if;

  -- Fase 1: uma escola por conta (o app abre só a primeira). Ver docs/fase-1-tarefas.md.
  if exists (select 1 from public.school_members m where m.user_id = v_user_id) then
    raise exception 'Esta conta já faz parte de outra escola. Para entrar nesta equipe, crie uma conta com outro e-mail.'
      using errcode = 'P0001', hint = 'member_of_other_school';
  end if;

  return v_invite;
end;
$$;

revoke execute on function public.school_invite_check(text, boolean) from public, anon, authenticated;

-- Prévia para a tela do convite: nome da escola, papel e validade. Só para quem está logado.
create function public.school_invite_preview(p_token text)
returns table (school_name text, role text, expires_at timestamptz)
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_invite public.school_invites := public.school_invite_check(p_token, false);
begin
  return query
  select s.name, v_invite.role, v_invite.expires_at
  from public.schools s
  where s.id = v_invite.school_id;
end;
$$;

revoke execute on function public.school_invite_preview(text) from public, anon;
grant execute on function public.school_invite_preview(text) to authenticated;

-- Aceite: quem está logado vira membro da escola do convite, com o papel do convite.
-- security definer como o create_school (o usuário não tem insert em school_members), com as
-- mesmas travas: exige login e serializa as chamadas do mesmo usuário.
create function public.accept_school_invite(p_token text)
returns table (school_id uuid, role text)
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_user_id uuid := auth.uid();
  v_invite public.school_invites;
begin
  if v_user_id is null then
    raise exception 'Entre na sua conta para aceitar o convite.'
      using errcode = '42501';
  end if;

  -- Mesma chave do create_school: aceitar um convite e criar uma escola ao mesmo tempo também
  -- ficam em fila, e a segunda chamada enxerga o que a primeira fez.
  perform pg_catalog.pg_advisory_xact_lock(
    pg_catalog.hashtext('create_school'),
    pg_catalog.hashtext(v_user_id::text)
  );

  -- Trava a linha do convite: duas pessoas aceitando juntas, a segunda vê o convite usado.
  v_invite := public.school_invite_check(p_token, true);

  insert into public.school_members (school_id, user_id, role)
  values (v_invite.school_id, v_user_id, v_invite.role);

  update public.school_invites
  set accepted_at = pg_catalog.now(), accepted_by = v_user_id
  where id = v_invite.id;

  return query select v_invite.school_id, v_invite.role;
end;
$$;

revoke execute on function public.accept_school_invite(text) from public, anon;
grant execute on function public.accept_school_invite(text) to authenticated;
