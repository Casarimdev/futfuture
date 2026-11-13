-- Tarefa 32: nome completo e apelido de cada pessoa da equipe, por escola, em school_members.
-- Ver "Escola e acesso" em docs/arquitetura.md.
--
-- Quem grava: só as funções abaixo (security definer).
--   - set_member_name: o próprio membro ou o dono da escola do membro.
--   - accept_school_invite: quem aceita o convite informa o próprio nome.
--   - create_school: o dono informa o próprio nome ao criar a escola.
-- O usuário não ganha grant de update nas colunas novas: o update de school_members para
-- authenticated continua só na coluna role (grant por coluna da tarefa 2), e a política de
-- update (owner trocando admin <-> coach) continua como está.
-- Leitura: a política e o grant de select atuais (qualquer membro da escola lê as linhas dela).
--
-- Nenhuma mensagem de erro daqui leva o nome digitado.

-- ===========================================================================
-- 1. Colunas
-- ===========================================================================

-- Formato já limpo: sem espaço nas pontas nem repetido. O nome tem pelo menos duas palavras.
-- Nulo: membro antigo, que aparece pelo e-mail até preencher.
alter table public.school_members
  add column full_name text
    constraint school_members_full_name_format
    check (full_name ~ '^\S+( \S+)+$' and char_length(full_name) <= 120),
  add column nickname text
    constraint school_members_nickname_format
    check (nickname ~ '^\S+( \S+)*$' and char_length(nickname) <= 30);

-- ===========================================================================
-- 2. Limpeza e conferência (mesmas regras de packages/shared/src/team.ts)
-- ===========================================================================

-- Junta espaços repetidos num só e tira os das pontas; texto vazio vira nulo. A lista de espaços
-- é explícita (a mesma do \s do JavaScript, usada em shared), para não depender do locale.
create function public.clean_member_text(p_text text)
returns text
language sql
immutable
parallel safe
set search_path = ''
as $$
  select nullif(
    pg_catalog.btrim(
      pg_catalog.regexp_replace(
        p_text,
        '[\t\n\v\f\r \u00a0\u1680\u2000-\u200a\u2028\u2029\u202f\u205f\u3000\ufeff]+',
        ' ',
        'g'
      )
    ),
    ''
  );
$$;

revoke execute on function public.clean_member_text(text) from public, anon, authenticated;

-- Devolve nome e apelido limpos ou lança o erro com hint fixo. Só chamada pelas funções abaixo.
create function public.member_names(p_full_name text, p_nickname text)
returns table (full_name text, nickname text)
language plpgsql
immutable
set search_path = ''
as $$
declare
  v_full_name text := public.clean_member_text(p_full_name);
  v_nickname text := public.clean_member_text(p_nickname);
  -- Caracteres de controle (C0 e C1) que sobram depois de juntar os espaços.
  v_control constant text := '[\u0001-\u001f\u007f-\u009f]';
begin
  if v_full_name is null then
    raise exception 'Digite o nome completo.'
      using errcode = '22023', hint = 'member_full_name_missing';
  end if;

  if v_full_name ~ v_control then
    raise exception 'O nome tem um caractere que não pode ser usado.'
      using errcode = '22023', hint = 'member_name_invalid';
  end if;

  if pg_catalog.strpos(v_full_name, ' ') = 0 then
    raise exception 'Digite nome e sobrenome.'
      using errcode = '22023', hint = 'member_full_name_short';
  end if;

  if pg_catalog.char_length(v_full_name) > 120 then
    raise exception 'O nome pode ter até 120 letras.'
      using errcode = '22023', hint = 'member_full_name_too_long';
  end if;

  if v_nickname ~ v_control then
    raise exception 'O apelido tem um caractere que não pode ser usado.'
      using errcode = '22023', hint = 'member_nickname_invalid';
  end if;

  if pg_catalog.char_length(v_nickname) > 30 then
    raise exception 'O apelido pode ter até 30 letras.'
      using errcode = '22023', hint = 'member_nickname_too_long';
  end if;

  return query select v_full_name, v_nickname;
end;
$$;

revoke execute on function public.member_names(text, text) from public, anon, authenticated;

-- ===========================================================================
-- 3. set_member_name: o próprio membro ou o dono da escola
-- ===========================================================================

-- security definer: o usuário não tem update em full_name e nickname. Confere tudo aqui:
-- login, membro da mesma escola, e "o próprio membro ou o dono".
create function public.set_member_name(
  p_member_id uuid,
  p_full_name text,
  p_nickname text default null
)
returns table (full_name text, nickname text)
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_user_id uuid := auth.uid();
  v_names record;
  v_member public.school_members;
begin
  if v_user_id is null then
    raise exception 'Entre na sua conta para mudar o nome.'
      using errcode = '42501';
  end if;

  -- Valida antes de ler o membro: o erro de formato não diz nada sobre o id.
  select * into v_names from public.member_names(p_full_name, p_nickname);

  select * into v_member from public.school_members m where m.id = p_member_id for update;

  -- Membro que não existe ou de outra escola: o mesmo erro (não revela se o id existe).
  if v_member.id is null or not public.is_member(v_member.school_id) then
    raise exception 'Não encontramos essa pessoa na equipe. Atualize a lista.'
      using errcode = 'P0002', hint = 'member_not_found';
  end if;

  -- Mesma escola: só o próprio membro ou o dono.
  if v_member.user_id <> v_user_id and not public.is_member(v_member.school_id, array['owner']) then
    raise exception 'Só o dono da escola muda o nome de outra pessoa.'
      using errcode = '42501', hint = 'member_name_forbidden';
  end if;

  update public.school_members
  set full_name = v_names.full_name, nickname = v_names.nickname
  where id = v_member.id;

  return query select v_names.full_name, v_names.nickname;
end;
$$;

revoke execute on function public.set_member_name(uuid, text, text) from public, anon;
grant execute on function public.set_member_name(uuid, text, text) to authenticated;

-- ===========================================================================
-- 4. list_school_members: com nome e apelido (o retorno muda, então drop e create)
-- ===========================================================================

drop function public.list_school_members(uuid);

-- security definer: lê auth.users. Por isso confere o owner antes de tudo.
create function public.list_school_members(p_school_id uuid)
returns table (
  member_id uuid,
  role text,
  email text,
  full_name text,
  nickname text,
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
  select m.id, m.role, u.email::text, m.full_name, m.nickname, m.created_at, m.user_id = auth.uid()
  from public.school_members m
  join auth.users u on u.id = m.user_id
  where m.school_id = p_school_id;
end;
$$;

revoke execute on function public.list_school_members(uuid) from public, anon;
grant execute on function public.list_school_members(uuid) to authenticated;

-- ===========================================================================
-- 5. accept_school_invite: quem aceita informa nome (obrigatório) e apelido (opcional)
-- ===========================================================================

-- Sai a versão sem nome: o aceite sem nome não deve mais existir.
drop function public.accept_school_invite(text);

-- Igual à versão da tarefa 24 (mesmas travas), mais o nome na linha do membro.
create function public.accept_school_invite(
  p_token text,
  p_full_name text,
  p_nickname text default null
)
returns table (school_id uuid, role text)
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_user_id uuid := auth.uid();
  v_names record;
  v_invite public.school_invites;
begin
  if v_user_id is null then
    raise exception 'Entre na sua conta para aceitar o convite.'
      using errcode = '42501';
  end if;

  -- Nome inválido: erro antes de travar ou gastar o convite.
  select * into v_names from public.member_names(p_full_name, p_nickname);

  -- Mesma chave do create_school: aceitar um convite e criar uma escola ao mesmo tempo
  -- ficam em fila.
  perform pg_catalog.pg_advisory_xact_lock(
    pg_catalog.hashtext('create_school'),
    pg_catalog.hashtext(v_user_id::text)
  );

  -- Trava a linha do convite: duas pessoas aceitando juntas, a segunda vê o convite usado.
  v_invite := public.school_invite_check(p_token, true);

  insert into public.school_members (school_id, user_id, role, full_name, nickname)
  values (v_invite.school_id, v_user_id, v_invite.role, v_names.full_name, v_names.nickname);

  update public.school_invites
  set accepted_at = pg_catalog.now(), accepted_by = v_user_id
  where id = v_invite.id;

  return query select v_invite.school_id, v_invite.role;
end;
$$;

revoke execute on function public.accept_school_invite(text, text, text) from public, anon;
grant execute on function public.accept_school_invite(text, text, text) to authenticated;

-- ===========================================================================
-- 6. create_school: o dono informa o próprio nome (o apelido fica para "Meus dados")
-- ===========================================================================

-- Sai a versão de 4 argumentos: criar escola sem o nome do dono não deve mais existir.
drop function public.create_school(text, text, text, text);

-- Igual à versão da tarefa 5 (uma escola por dono, chamadas em fila), mais o nome do dono.
create function public.create_school(
  p_name text,
  p_phone text,
  p_full_name text,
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
  v_names record;
  v_school public.schools;
begin
  if v_user_id is null then
    raise exception 'Entre na sua conta para criar a escola.'
      using errcode = '42501';
  end if;

  select * into v_names from public.member_names(p_full_name, null);

  -- Serializa as chamadas do mesmo usuário até o fim da transação.
  -- Chave 1: esta função; chave 2: o usuário.
  perform pg_catalog.pg_advisory_xact_lock(
    pg_catalog.hashtext('create_school'),
    pg_catalog.hashtext(v_user_id::text)
  );

  if exists (
    select 1 from public.school_members m
    where m.user_id = v_user_id and m.role = 'owner'
  ) then
    -- O hint fixo é o que o app usa para reconhecer este caso (isAlreadyOwnerError).
    raise exception 'Você já tem uma escola cadastrada.'
      using errcode = 'P0001', hint = 'already_owner';
  end if;

  insert into public.schools (name, phone, city, state)
  values (p_name, p_phone, p_city, p_state)
  returning * into v_school;

  insert into public.school_members (school_id, user_id, role, full_name)
  values (v_school.id, v_user_id, 'owner', v_names.full_name);

  return v_school;
end;
$$;

revoke execute on function public.create_school(text, text, text, text, text) from public, anon;
grant execute on function public.create_school(text, text, text, text, text) to authenticated;
