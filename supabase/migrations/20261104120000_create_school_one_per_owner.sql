-- Tarefa 5: create_school não deixa o mesmo dono criar uma segunda escola.
-- O app já confere antes de chamar (AuthProvider.checkSchoolNow), mas isso não segura dois
-- toques quase juntos, dois aparelhos ao mesmo tempo nem uma resposta perdida na rede seguida
-- de nova tentativa. A trava de verdade fica aqui.
--
-- Regra da Fase 1: cada usuário é owner de no máximo uma escola. Quem é só coach ou admin de
-- outra escola ainda pode criar a sua. Esta regra será revista quando entrarem as várias
-- unidades (fase 3).

create or replace function public.create_school(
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

  -- Serializa as chamadas do mesmo usuário até o fim da transação: a segunda chamada simultânea
  -- espera a primeira terminar e então enxerga a escola já criada.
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

  insert into public.school_members (school_id, user_id, role)
  values (v_school.id, v_user_id, 'owner');

  return v_school;
end;
$$;

revoke execute on function public.create_school(text, text, text, text) from public, anon;
grant execute on function public.create_school(text, text, text, text) to authenticated;
