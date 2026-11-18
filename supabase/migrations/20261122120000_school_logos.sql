-- Tarefa 17, bloco 4: escudo da escola no Storage e cor/escudo na página do responsável.

-- 1) Bucket privado do escudo: PNG, JPEG ou WebP até 1 MB (o Storage recusa o resto antes de
--    gravar). SVG não entra: pode levar script.
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values (
  'school-logos',
  'school-logos',
  false,
  1048576,
  array['image/png', 'image/jpeg', 'image/webp']
)
on conflict (id) do update
  set public = excluded.public,
      file_size_limit = excluded.file_size_limit,
      allowed_mime_types = excluded.allowed_mime_types;

-- 2) Caminho do escudo: <id da escola>/<uuid>.<png|jpg|webp>. A pasta é a escola. Fora desse
--    formato, null (e as políticas abaixo recusam, porque is_member(null) é falso).
create function public.school_logo_school_id(p_name text)
returns uuid
language sql
immutable
set search_path = ''
as $$
  select case
    when p_name ~ '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\.(png|jpg|webp)$'
    then pg_catalog.split_part(p_name, '/', 1)::uuid
  end;
$$;

-- As políticas do Storage rodam com o papel de quem chama: authenticated precisa de execute.
-- A função só lê o texto que recebe.
revoke execute on function public.school_logo_school_id(text) from public, anon;
grant execute on function public.school_logo_school_id(text) to authenticated, service_role;

-- 3) RLS do Storage por escola. Ler: qualquer membro da escola (a tela de Configurações e a
--    prévia). Gravar, trocar e apagar: só o owner (na Fase 1, só ele edita a escola).
create policy school_logos_select on storage.objects
  for select to authenticated
  using (
    bucket_id = 'school-logos'
    and public.is_member(public.school_logo_school_id(name))
  );

create policy school_logos_insert on storage.objects
  for insert to authenticated
  with check (
    bucket_id = 'school-logos'
    and public.is_member(public.school_logo_school_id(name), array['owner'])
  );

create policy school_logos_update on storage.objects
  for update to authenticated
  using (
    bucket_id = 'school-logos'
    and public.is_member(public.school_logo_school_id(name), array['owner'])
  )
  with check (
    bucket_id = 'school-logos'
    and public.is_member(public.school_logo_school_id(name), array['owner'])
  );

create policy school_logos_delete on storage.objects
  for delete to authenticated
  using (
    bucket_id = 'school-logos'
    and public.is_member(public.school_logo_school_id(name), array['owner'])
  );

-- 4) logo_path só aponta para a pasta da própria escola. Um check que dá NULL passa: por isso
--    o "is not null" antes da comparação.
alter table public.schools
  add constraint schools_logo_path_own_folder check (
    logo_path is null
    or (
      public.school_logo_school_id(logo_path) is not null
      and public.school_logo_school_id(logo_path) = id
    )
  );

-- 5) A página do responsável passa a receber o caminho do escudo. A API troca o caminho por um
--    endereço assinado de 10 minutos; o caminho não vai para a página. Mesma assinatura: os
--    grants continuam (só a service role).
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
        'timezone', s.timezone,
        'logoPath', s.logo_path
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
