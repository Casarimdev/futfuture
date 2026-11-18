-- Tarefa 17, bloco 1: link pessoal do responsável.
-- O token (32 bytes aleatórios, base64url, 43 caracteres) só existe no link; aqui fica o sha256.
-- Um token por mensagem, válido por 30 dias. Ninguém do app lê esta tabela; emitir e revogar
-- passam por funções. A leitura pelo token é só da service role (rota da página, na API).
-- Nenhuma mensagem de erro daqui leva token, nome ou telefone.

create table public.guardian_links (
  id uuid primary key default gen_random_uuid(),
  created_at timestamptz not null default now(),
  school_id uuid not null,
  guardian_id uuid not null,
  token_hash bytea not null unique check (pg_catalog.octet_length(token_hash) = 32),
  expires_at timestamptz not null,
  constraint guardian_links_guardian_fkey foreign key (guardian_id, school_id)
    references public.guardians (id, school_id) on delete cascade,
  constraint guardian_links_expires_after_created check (expires_at > created_at)
);

create index guardian_links_guardian_id_idx on public.guardian_links (guardian_id, created_at);

alter table public.guardian_links enable row level security;
-- Sem política para authenticated nem anon: nem o dono lê (não há o que mostrar).
grant select, insert, update, delete on public.guardian_links to service_role;

create function public.guardian_link_token_hash(p_token text)
returns bytea
language sql
immutable
set search_path = ''
as $$
  select pg_catalog.sha256(pg_catalog.convert_to(p_token, 'UTF8'));
$$;

revoke execute on function public.guardian_link_token_hash(text) from public, anon, authenticated;

-- Emite um link e devolve o token uma vez só. Quem chama: a service role (jobs, webhook) ou o
-- dono/admin da escola do responsável. Apaga os vencidos do responsável e mantém no máximo 50
-- valendo (o mais antigo sai).
-- security definer: o usuário não tem insert em guardian_links (não escolhe hash nem validade).
create function public.issue_guardian_link(p_guardian_id uuid)
returns table (token text, expires_at timestamptz)
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_system boolean := coalesce(auth.jwt() ->> 'role', '') = 'service_role';
  v_school_id uuid;
  v_token text;
  v_link public.guardian_links;
begin
  -- for share: espera uma troca de telefone em andamento (que apaga os links) terminar.
  select g.school_id into v_school_id
  from public.guardians g
  where g.id = p_guardian_id
  for share;

  if not v_system then
    if v_school_id is null or auth.uid() is null or not public.is_member(v_school_id) then
      raise exception 'Não encontramos esse responsável.'
        using errcode = 'P0002', hint = 'guardian_not_found';
    end if;
    if not public.is_member(v_school_id, array['owner', 'admin']) then
      raise exception 'Só o dono e o administrador podem enviar o link da página.'
        using errcode = '42501';
    end if;
  elsif v_school_id is null then
    raise exception 'Não encontramos esse responsável.'
      using errcode = 'P0002', hint = 'guardian_not_found';
  end if;

  delete from public.guardian_links l
  where l.guardian_id = p_guardian_id and l.expires_at <= pg_catalog.now();

  delete from public.guardian_links l
  where l.id in (
    select l2.id from public.guardian_links l2
    where l2.guardian_id = p_guardian_id
    order by l2.created_at desc, l2.id desc
    offset 49
  );

  v_token := pg_catalog.rtrim(
    pg_catalog.translate(pg_catalog.encode(extensions.gen_random_bytes(32), 'base64'), '+/', '-_'),
    '='
  );

  insert into public.guardian_links (school_id, guardian_id, token_hash, expires_at)
  values (
    v_school_id,
    p_guardian_id,
    public.guardian_link_token_hash(v_token),
    pg_catalog.now() + interval '30 days'
  )
  returning * into v_link;

  return query select v_token, v_link.expires_at;
end;
$$;

revoke execute on function public.issue_guardian_link(uuid) from public, anon;
grant execute on function public.issue_guardian_link(uuid) to authenticated, service_role;

-- Desativa todos os links do responsável (apaga). Só dono e admin; devolve quantos apagou.
create function public.revoke_guardian_links(p_guardian_id uuid)
returns integer
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_school_id uuid;
  v_count integer;
begin
  select g.school_id into v_school_id
  from public.guardians g
  where g.id = p_guardian_id
  for update;

  if v_school_id is null or auth.uid() is null or not public.is_member(v_school_id) then
    raise exception 'Não encontramos esse responsável.'
      using errcode = 'P0002', hint = 'guardian_not_found';
  end if;
  if not public.is_member(v_school_id, array['owner', 'admin']) then
    raise exception 'Só o dono e o administrador podem desativar os links da página.'
      using errcode = '42501';
  end if;

  delete from public.guardian_links l where l.guardian_id = p_guardian_id;
  get diagnostics v_count = row_count;
  return v_count;
end;
$$;

revoke execute on function public.revoke_guardian_links(uuid) from public, anon;
grant execute on function public.revoke_guardian_links(uuid) to authenticated;

-- Telefone novo: os links mandados para o número antigo deixam de valer.
-- security definer: quem edita o responsável não tem delete em guardian_links.
create function public.guardians_revoke_links_on_phone_change()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  delete from public.guardian_links l where l.guardian_id = new.id;
  return null;
end;
$$;

revoke execute on function public.guardians_revoke_links_on_phone_change()
  from public, anon, authenticated;

create trigger guardians_revoke_links_on_phone_change
  after update of phone on public.guardians
  for each row
  when (old.phone is distinct from new.phone)
  execute function public.guardians_revoke_links_on_phone_change();

-- Link valendo → (responsável, escola, validade). Errado, vencido, apagado ou fora do formato:
-- nenhuma linha (os casos não se distinguem). Uso interno.
create function public.guardian_link_resolve(p_token text)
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

revoke execute on function public.guardian_link_resolve(text) from public, anon, authenticated;

-- O cabeçalho da página: escola, primeiro nome do responsável e dos filhos ativos (o primeiro
-- trecho sem espaço do nome; o nome completo não sai do banco).
-- null quando o link não vale. Só a service role executa (a rota da API, com o limite de
-- tentativas); security invoker: a service role já lê essas tabelas.
create function public.guardian_page_access(p_token text)
returns jsonb
language plpgsql
stable
set search_path = ''
as $$
declare
  v_guardian_id uuid;
  v_school_id uuid;
  v_expires_at timestamptz;
begin
  select r.guardian_id, r.school_id, r.expires_at
    into v_guardian_id, v_school_id, v_expires_at
  from public.guardian_link_resolve(p_token) r;

  if v_guardian_id is null then
    return null;
  end if;

  return (
    select pg_catalog.jsonb_build_object(
      'school', pg_catalog.jsonb_build_object(
        'name', s.name,
        'brandColor', s.brand_color,
        'timezone', s.timezone
      ),
      'guardian', pg_catalog.jsonb_build_object(
        'firstName', pg_catalog.substring(g.name, '\S+')
      ),
      'children', coalesce((
        select pg_catalog.jsonb_agg(
          pg_catalog.jsonb_build_object(
            'id', st.id,
            'firstName', pg_catalog.substring(st.name, '\S+')
          )
          order by st.name, st.id
        )
        from public.students st
        where st.guardian_id = g.id and st.school_id = g.school_id and st.active
      ), '[]'::jsonb),
      'expiresAt', v_expires_at
    )
    from public.guardians g
    join public.schools s on s.id = g.school_id
    where g.id = v_guardian_id and g.school_id = v_school_id
  );
end;
$$;

revoke execute on function public.guardian_page_access(text) from public, anon, authenticated;
grant execute on function public.guardian_page_access(text) to service_role;
