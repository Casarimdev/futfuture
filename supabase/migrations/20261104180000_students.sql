-- Tarefa 7: responsáveis, alunos e matrículas em turmas.
-- Ver "Turmas, alunos e responsáveis" e "Isolamento por escola (RLS)" em docs/arquitetura.md.
--
-- Nada se apaga pelo app: aluno se inativa (active = false) e matrícula se encerra (end_date).
-- O histórico de turmas do aluno fica em enrollments.
--
-- Regra que vale para qualquer caminho de escrita (funções abaixo ou PostgREST direto), garantida
-- por gatilho: matrícula aberta só existe para aluno ativo em turma ativa.
--
-- Dados de responsáveis (telefone, CPF, e-mail) só owner e admin leem. O coach lê alunos e
-- matrículas (a chamada só precisa do nome).
--
-- Nenhuma mensagem de erro daqui leva valor digitado pelo usuário (CPF, telefone, data).

-- ---------------------------------------------------------------------------
-- Hoje no fuso da escola
-- ---------------------------------------------------------------------------

-- security invoker: quem não é membro não enxerga a escola e recebe erro, nunca uma data.
create function public.school_today(p_school_id uuid)
returns date
language plpgsql
stable
set search_path = ''
as $$
declare
  v_today date;
begin
  select (pg_catalog.now() at time zone s.timezone)::date into v_today
  from public.schools s
  where s.id = p_school_id;

  if v_today is null then
    raise exception 'Não encontramos a escola.'
      using errcode = '42501', hint = 'school_not_found';
  end if;
  return v_today;
end;
$$;

revoke execute on function public.school_today(uuid) from public, anon;
grant execute on function public.school_today(uuid) to authenticated, service_role;

-- ---------------------------------------------------------------------------
-- Tabelas
-- ---------------------------------------------------------------------------

-- As FKs compostas (id, school_id) abaixo garantem que aluno, responsável, turma e matrícula
-- são da mesma escola. O check de FK não passa pelo RLS: sem elas, A poderia ligar um aluno seu
-- a um responsável ou a uma turma de B sabendo só o uuid.
-- on delete padrão (no action): é checado no fim do comando, então o cascade de schools apaga
-- tudo em qualquer ordem.
alter table public.class_groups
  add constraint class_groups_id_school_id_key unique (id, school_id);

create table public.guardians (
  id uuid primary key default gen_random_uuid(),
  created_at timestamptz not null default now(),
  school_id uuid not null references public.schools on delete cascade,
  name text not null check (btrim(name) <> '' and char_length(name) <= 120),
  -- E.164 (+5511...). Obrigatório: é por ele que a cobrança chega.
  phone text not null check (phone ~ '^\+[1-9][0-9]{7,14}$'),
  email text check (email ~ '^[^@\s]+@[^@\s]+\.[^@\s]+$' and char_length(email) <= 254),
  -- CPF, só dígitos. Opcional (só quando o provedor de pagamento exigir).
  document text check (document ~ '^[0-9]{11}$'),
  -- Login do responsável fica para a Fase 2. O app nunca grava esta coluna.
  user_id uuid references auth.users on delete set null,
  -- Mesmo telefone na mesma escola = mesmo responsável (irmãos). Também impede que dois
  -- cadastros simultâneos criem o responsável duas vezes. Em outra escola pode repetir.
  constraint guardians_school_id_phone_key unique (school_id, phone),
  constraint guardians_id_school_id_key unique (id, school_id)
);

create table public.students (
  id uuid primary key default gen_random_uuid(),
  created_at timestamptz not null default now(),
  school_id uuid not null references public.schools on delete cascade,
  name text not null check (btrim(name) <> '' and char_length(name) <= 120),
  -- Opcional. "Não no futuro" fica no formulário (o check não pode usar a data de hoje).
  birth_date date check (birth_date >= '1900-01-01'),
  guardian_id uuid not null,
  -- CPF, só dígitos. Opcional.
  document text check (document ~ '^[0-9]{11}$'),
  active boolean not null default true,
  -- Sem campo na tela por enquanto. Dados médicos não vão aqui (Fase 2, tabela restrita).
  notes text check (char_length(notes) <= 1000),
  constraint students_id_school_id_key unique (id, school_id),
  constraint students_guardian_fkey foreign key (guardian_id, school_id)
    references public.guardians (id, school_id)
);

create table public.enrollments (
  id uuid primary key default gen_random_uuid(),
  created_at timestamptz not null default now(),
  school_id uuid not null references public.schools on delete cascade,
  student_id uuid not null,
  class_group_id uuid not null,
  -- Preenchida pelo gatilho com hoje no fuso da escola.
  start_date date not null,
  -- Nula = matrícula aberta.
  end_date date,
  constraint enrollments_end_after_start check (end_date >= start_date),
  constraint enrollments_student_fkey foreign key (student_id, school_id)
    references public.students (id, school_id),
  constraint enrollments_class_group_fkey foreign key (class_group_id, school_id)
    references public.class_groups (id, school_id)
);

-- Um aluno pode estar em várias turmas, mas não aberto duas vezes na mesma.
create unique index enrollments_open_student_class_group_key
  on public.enrollments (student_id, class_group_id)
  where end_date is null;

create index guardians_school_id_idx on public.guardians (school_id);
create index students_school_id_idx on public.students (school_id);
create index students_guardian_id_idx on public.students (guardian_id);
create index enrollments_school_id_idx on public.enrollments (school_id);
create index enrollments_open_class_group_id_idx on public.enrollments (class_group_id)
  where end_date is null;

-- ---------------------------------------------------------------------------
-- Gatilhos: matrícula aberta só para aluno ativo em turma ativa
-- ---------------------------------------------------------------------------

-- Todos security invoker: o RLS de quem fez a alteração continua valendo dentro deles.

create function public.enrollments_check_open()
returns trigger
language plpgsql
security invoker
set search_path = ''
as $$
declare
  v_active boolean;
begin
  -- O histórico (lido pela sequência de presença) não se reescreve: matrícula encerrada não
  -- reabre nem muda de data; e encerrar grava sempre hoje, qualquer que seja a data enviada.
  if tg_op = 'UPDATE' then
    if old.end_date is not null then
      if new.end_date is distinct from old.end_date then
        raise exception 'Esta matrícula já foi encerrada. Para voltar, matricule o aluno de novo.'
          using errcode = 'P0001', hint = 'enrollment_closed';
      end if;
      return new;
    end if;
    if new.end_date is not null then
      new.end_date := pg_catalog.greatest(new.start_date, public.school_today(new.school_id));
      return new;
    end if;
  end if;

  if tg_op = 'INSERT' and new.start_date is null then
    new.start_date := public.school_today(new.school_id);
  end if;

  if new.end_date is not null then
    return new;
  end if;

  -- "for share" espera uma inativação ou um arquivamento em andamento terminar e lê o valor novo;
  -- e faz a inativação esperar esta matrícula, que então é encerrada pelo gatilho dela.
  -- Sem linha (outra escola ou id que não existe): segue, e a FK composta recusa.
  select s.active into v_active
  from public.students s
  where s.id = new.student_id and s.school_id = new.school_id
  for share;
  if v_active is false then
    raise exception 'Este aluno está inativo. Reative o aluno antes de colocá-lo numa turma.'
      using errcode = 'P0001', hint = 'student_inactive';
  end if;

  v_active := null;
  select c.active into v_active
  from public.class_groups c
  where c.id = new.class_group_id and c.school_id = new.school_id
  for share;
  if v_active is false then
    raise exception 'Esta turma está arquivada. Escolha uma turma ativa.'
      using errcode = 'P0001', hint = 'class_group_archived';
  end if;

  return new;
end;
$$;

revoke execute on function public.enrollments_check_open() from public, anon, authenticated;

create trigger enrollments_check_open
  before insert or update on public.enrollments
  for each row execute function public.enrollments_check_open();

-- Aluno inativado: encerra as matrículas abertas dele hoje.
create function public.students_close_enrollments()
returns trigger
language plpgsql
security invoker
set search_path = ''
as $$
declare
  v_today date := public.school_today(new.school_id);
begin
  update public.enrollments e
  set end_date = pg_catalog.greatest(e.start_date, v_today)
  where e.student_id = new.id and e.end_date is null;
  return null;
end;
$$;

revoke execute on function public.students_close_enrollments() from public, anon, authenticated;

create trigger students_close_enrollments
  after update of active on public.students
  for each row
  when (old.active and not new.active)
  execute function public.students_close_enrollments();

-- Turma arquivada: encerra as matrículas abertas dela hoje. Reativar não reabre.
create function public.class_groups_close_enrollments()
returns trigger
language plpgsql
security invoker
set search_path = ''
as $$
declare
  v_today date := public.school_today(new.school_id);
begin
  update public.enrollments e
  set end_date = pg_catalog.greatest(e.start_date, v_today)
  where e.class_group_id = new.id and e.end_date is null;
  return null;
end;
$$;

revoke execute on function public.class_groups_close_enrollments() from public, anon, authenticated;

create trigger class_groups_close_enrollments
  after update of active on public.class_groups
  for each row
  when (old.active and not new.active)
  execute function public.class_groups_close_enrollments();

-- ---------------------------------------------------------------------------
-- RLS
-- ---------------------------------------------------------------------------

alter table public.guardians enable row level security;
alter table public.students enable row level security;
alter table public.enrollments enable row level security;

-- Responsáveis: só owner e admin (telefone, CPF e e-mail não chegam ao coach).
create policy guardians_select on public.guardians
  for select to authenticated
  using (public.is_member(school_id, array['owner', 'admin']));

create policy guardians_insert on public.guardians
  for insert to authenticated
  with check (public.is_member(school_id, array['owner', 'admin']));

create policy guardians_update on public.guardians
  for update to authenticated
  using (public.is_member(school_id, array['owner', 'admin']))
  with check (public.is_member(school_id, array['owner', 'admin']));

-- Alunos e matrículas: todo membro lê; owner e admin cadastram e editam.
create policy students_select on public.students
  for select to authenticated
  using (public.is_member(school_id));

create policy students_insert on public.students
  for insert to authenticated
  with check (public.is_member(school_id, array['owner', 'admin']));

create policy students_update on public.students
  for update to authenticated
  using (public.is_member(school_id, array['owner', 'admin']))
  with check (public.is_member(school_id, array['owner', 'admin']));

create policy enrollments_select on public.enrollments
  for select to authenticated
  using (public.is_member(school_id));

create policy enrollments_insert on public.enrollments
  for insert to authenticated
  with check (public.is_member(school_id, array['owner', 'admin']));

create policy enrollments_update on public.enrollments
  for update to authenticated
  using (public.is_member(school_id, array['owner', 'admin']))
  with check (public.is_member(school_id, array['owner', 'admin']));

-- Sem política nem grant de delete. Grants por coluna: ninguém escolhe id, created_at nem
-- user_id, nem muda school_id, o responsável de um aluno, o aluno ou a turma de uma matrícula,
-- nem a data de início (o gatilho põe hoje).
grant select on public.guardians to authenticated;
grant insert (school_id, name, phone, email, document) on public.guardians to authenticated;
grant update (name, phone, email, document) on public.guardians to authenticated;
grant select, insert, update, delete on public.guardians to service_role;

grant select on public.students to authenticated;
grant insert (school_id, name, birth_date, guardian_id, document, active, notes)
  on public.students to authenticated;
grant update (name, birth_date, document, active, notes) on public.students to authenticated;
grant select, insert, update, delete on public.students to service_role;

grant select on public.enrollments to authenticated;
grant insert (school_id, student_id, class_group_id) on public.enrollments to authenticated;
grant update (end_date) on public.enrollments to authenticated;
grant select, insert, update, delete on public.enrollments to service_role;

-- ---------------------------------------------------------------------------
-- Funções chamadas pelo app (security invoker: o RLS do usuário vale aqui dentro)
-- ---------------------------------------------------------------------------

-- Aluno visível para o usuário e o papel dele permite editar. Devolve a escola do aluno.
-- Qualquer membro enxerga o aluno; só owner e admin passam daqui.
create function public.student_school_for_edit(p_student_id uuid)
returns uuid
language plpgsql
stable
security invoker
set search_path = ''
as $$
declare
  v_school_id uuid;
begin
  select s.school_id into v_school_id from public.students s where s.id = p_student_id;
  if v_school_id is null then
    raise exception 'Não encontramos esse aluno.'
      using errcode = 'P0002', hint = 'student_not_found';
  end if;
  if not public.is_member(v_school_id, array['owner', 'admin']) then
    raise exception 'Só o dono ou um administrador pode mudar os alunos.'
      using errcode = '42501';
  end if;
  return v_school_id;
end;
$$;

revoke execute on function public.student_school_for_edit(uuid) from public, anon;
grant execute on function public.student_school_for_edit(uuid) to authenticated;

-- Abre a matrícula. O mesmo aluno já aberto na turma vira already_enrolled.
create function public.open_enrollment(p_school_id uuid, p_student_id uuid, p_class_group_id uuid)
returns public.enrollments
language plpgsql
security invoker
set search_path = ''
as $$
declare
  v_enrollment public.enrollments;
begin
  insert into public.enrollments (school_id, student_id, class_group_id)
  values (p_school_id, p_student_id, p_class_group_id)
  returning * into v_enrollment;
  return v_enrollment;
exception
  when unique_violation then
    raise exception 'O aluno já está nesta turma.'
      using errcode = 'P0001', hint = 'already_enrolled';
end;
$$;

revoke execute on function public.open_enrollment(uuid, uuid, uuid) from public, anon;
grant execute on function public.open_enrollment(uuid, uuid, uuid) to authenticated;

-- Cadastro: responsável (reaproveitado pelo telefone), aluno e a primeira matrícula, juntos.
create function public.create_student(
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

  insert into public.students (school_id, name, birth_date, guardian_id, document)
  values (p_school_id, p_name, p_birth_date, v_guardian_id, p_document)
  returning * into v_student;

  perform public.open_enrollment(p_school_id, v_student.id, p_class_group_id);

  return v_student;
end;
$$;

revoke execute on function public.create_student(uuid, text, text, text, uuid, date, text, text, text)
  from public, anon;
grant execute on function public.create_student(uuid, text, text, text, uuid, date, text, text, text)
  to authenticated;

-- Edição: dados do aluno e do responsável dele (que valem também para os irmãos).
create function public.update_student(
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
  set name = p_name, birth_date = p_birth_date, document = p_document
  where id = p_student_id
  returning * into v_student;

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

revoke execute on function public.update_student(uuid, text, text, text, date, text, text, text)
  from public, anon;
grant execute on function public.update_student(uuid, text, text, text, date, text, text, text)
  to authenticated;

-- "Adicionar a outra turma".
create function public.enroll_student(p_student_id uuid, p_class_group_id uuid)
returns public.enrollments
language plpgsql
security invoker
set search_path = ''
as $$
begin
  return public.open_enrollment(
    public.student_school_for_edit(p_student_id), p_student_id, p_class_group_id
  );
end;
$$;

revoke execute on function public.enroll_student(uuid, uuid) from public, anon;
grant execute on function public.enroll_student(uuid, uuid) to authenticated;

-- Encerra hoje a matrícula aberta do aluno na turma.
create function public.close_enrollment(p_school_id uuid, p_student_id uuid, p_class_group_id uuid)
returns void
language plpgsql
security invoker
set search_path = ''
as $$
declare
  v_today date := public.school_today(p_school_id);
begin
  update public.enrollments e
  set end_date = pg_catalog.greatest(e.start_date, v_today)
  where e.student_id = p_student_id
    and e.class_group_id = p_class_group_id
    and e.end_date is null;
  if not found then
    raise exception 'O aluno não está nesta turma.'
      using errcode = 'P0001', hint = 'not_enrolled';
  end if;
end;
$$;

revoke execute on function public.close_enrollment(uuid, uuid, uuid) from public, anon;
grant execute on function public.close_enrollment(uuid, uuid, uuid) to authenticated;

-- "Tirar da turma".
create function public.remove_student_from_class_group(p_student_id uuid, p_class_group_id uuid)
returns void
language plpgsql
security invoker
set search_path = ''
as $$
begin
  perform public.close_enrollment(
    public.student_school_for_edit(p_student_id), p_student_id, p_class_group_id
  );
end;
$$;

revoke execute on function public.remove_student_from_class_group(uuid, uuid) from public, anon;
grant execute on function public.remove_student_from_class_group(uuid, uuid) to authenticated;

-- "Trocar de turma": encerra uma e abre a outra, juntas.
create function public.change_student_class_group(
  p_student_id uuid,
  p_from_class_group_id uuid,
  p_to_class_group_id uuid
)
returns public.enrollments
language plpgsql
security invoker
set search_path = ''
as $$
declare
  v_school_id uuid := public.student_school_for_edit(p_student_id);
begin
  perform public.close_enrollment(v_school_id, p_student_id, p_from_class_group_id);
  return public.open_enrollment(v_school_id, p_student_id, p_to_class_group_id);
end;
$$;

revoke execute on function public.change_student_class_group(uuid, uuid, uuid) from public, anon;
grant execute on function public.change_student_class_group(uuid, uuid, uuid) to authenticated;

-- Arquivar turma. O gatilho de class_groups encerra as matrículas abertas na mesma transação;
-- a função existe para o app ter um caminho só e um erro claro para quem não pode.
create function public.archive_class_group(p_class_group_id uuid)
returns public.class_groups
language plpgsql
security invoker
set search_path = ''
as $$
declare
  v_school_id uuid;
  v_group public.class_groups;
begin
  select c.school_id into v_school_id from public.class_groups c where c.id = p_class_group_id;
  if v_school_id is null then
    raise exception 'Não encontramos essa turma.'
      using errcode = 'P0002', hint = 'class_group_not_found';
  end if;
  if not public.is_member(v_school_id, array['owner', 'admin']) then
    raise exception 'Só o dono ou um administrador pode mudar as turmas.'
      using errcode = '42501';
  end if;

  update public.class_groups
  set active = false
  where id = p_class_group_id
  returning * into v_group;
  return v_group;
end;
$$;

revoke execute on function public.archive_class_group(uuid) from public, anon;
grant execute on function public.archive_class_group(uuid) to authenticated;
