-- Tarefa 8: importação de alunos por planilha ou lista colada.
-- Ver "LGPD e importação" e "Turmas, alunos e responsáveis" em docs/arquitetura.md.
--
-- O arquivo é lido no aparelho e não chega aqui: a API manda só as linhas já lidas e validadas.
-- Cada linha passa pelo mesmo create_student do cadastro (responsável reaproveitado pelo
-- telefone, aluno e matrícula pelo gatilho de enrollments), num ponto de salvamento próprio.
--
-- imports guarda só contagens e, para as linhas que não entraram, o número da linha e um código.
-- Nunca nome, telefone, CPF ou data: um check recusa qualquer outra chave.

-- ---------------------------------------------------------------------------
-- create_student: turma opcional
-- ---------------------------------------------------------------------------

-- A importação aceita "Sem turma". Com p_class_group_id nulo, o aluno nasce sem matrícula; com
-- turma, nada muda. O formulário do app continua exigindo turma (studentSchema).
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

  insert into public.students (school_id, name, birth_date, guardian_id, document)
  values (p_school_id, p_name, p_birth_date, v_guardian_id, p_document)
  returning * into v_student;

  if p_class_group_id is not null then
    perform public.open_enrollment(p_school_id, v_student.id, p_class_group_id);
  end if;

  return v_student;
end;
$$;

-- ---------------------------------------------------------------------------
-- Nome para comparar
-- ---------------------------------------------------------------------------

-- Mesmo critério do normalizeForSearch (packages/shared): sem acento (NFD sem as marcas),
-- minúsculas, espaços repetidos viram um e apóstrofo tipográfico vira o simples.
-- "  João  D’Ávila " e "joao d'avila" dão o mesmo. Os dois lados são testados com os mesmos casos.
create function public.normalize_person_name(p_name text)
returns text
language sql
immutable
parallel safe
set search_path = ''
as $$
  select pg_catalog.btrim(
    pg_catalog.regexp_replace(
      pg_catalog.translate(
        pg_catalog.lower(
          -- Marcas de acento: U+0300 a U+036F.
          pg_catalog.regexp_replace(
            pg_catalog.normalize(p_name, 'NFD'),
            '[' || pg_catalog.chr(768) || '-' || pg_catalog.chr(879) || ']',
            '',
            'g'
          )
        ),
        -- Apóstrofos tipográficos U+2019 e U+02BC viram o simples.
        pg_catalog.chr(8217) || pg_catalog.chr(700),
        $q$''$q$
      ),
      '\s+',
      ' ',
      'g'
    )
  );
$$;

revoke execute on function public.normalize_person_name(text) from public, anon;
grant execute on function public.normalize_person_name(text) to authenticated, service_role;

-- ---------------------------------------------------------------------------
-- imports
-- ---------------------------------------------------------------------------

-- Lista de erros sem dado pessoal: array de no máximo 500 objetos com exatamente
-- {"line": inteiro > 0, "code": "codigo_em_minusculas"}.
create function public.is_import_errors(p_errors jsonb)
returns boolean
language sql
immutable
parallel safe
set search_path = ''
as $$
  select pg_catalog.jsonb_typeof(p_errors) = 'array'
    and pg_catalog.jsonb_array_length(p_errors) <= 500
    and not exists (
      select 1
      from pg_catalog.jsonb_array_elements(p_errors) as e(item)
      where not (
        pg_catalog.jsonb_typeof(e.item) = 'object'
        and (select pg_catalog.array_agg(k order by k) from pg_catalog.jsonb_object_keys(e.item) as k)
          = array['code', 'line']
        and pg_catalog.jsonb_typeof(e.item -> 'line') = 'number'
        and (e.item ->> 'line') ~ '^[1-9][0-9]{0,6}$'
        and pg_catalog.jsonb_typeof(e.item -> 'code') = 'string'
        and (e.item ->> 'code') ~ '^[a-z_]{1,40}$'
      )
    );
$$;

revoke execute on function public.is_import_errors(jsonb) from public, anon;
grant execute on function public.is_import_errors(jsonb) to authenticated, service_role;

create table public.imports (
  id uuid primary key default gen_random_uuid(),
  created_at timestamptz not null default now(),
  school_id uuid not null references public.schools on delete cascade,
  kind text not null default 'students' check (kind in ('students')),
  source text not null check (source in ('csv', 'xlsx', 'paste')),
  rows_total integer not null check (rows_total between 1 and 500),
  rows_ok integer not null check (rows_ok >= 0),
  -- Já cadastrados (mesmo nome e mesmo telefone do responsável): não entram de novo.
  rows_skipped integer not null check (rows_skipped >= 0),
  rows_error integer not null check (rows_error >= 0),
  -- Só número da linha e código. Ver is_import_errors.
  errors jsonb not null default '[]' check (public.is_import_errors(errors)),
  -- Quem importou. Nulo se o usuário for apagado.
  created_by uuid default auth.uid() references auth.users on delete set null,
  constraint imports_rows_sum check (rows_total = rows_ok + rows_skipped + rows_error),
  constraint imports_errors_count check (pg_catalog.jsonb_array_length(errors) = rows_error)
);

create index imports_school_id_idx on public.imports (school_id);

alter table public.imports enable row level security;

-- Só owner e admin: o coach não importa nem vê o histórico.
create policy imports_select on public.imports
  for select to authenticated
  using (public.is_member(school_id, array['owner', 'admin']));

create policy imports_insert on public.imports
  for insert to authenticated
  with check (
    public.is_member(school_id, array['owner', 'admin'])
    and created_by = auth.uid()
  );

-- Registro histórico: sem update nem delete. id, created_at e created_by não se escolhem.
grant select on public.imports to authenticated;
grant insert (school_id, kind, source, rows_total, rows_ok, rows_skipped, rows_error, errors)
  on public.imports to authenticated;
grant select, insert, update, delete on public.imports to service_role;

-- ---------------------------------------------------------------------------
-- import_students
-- ---------------------------------------------------------------------------

-- p_rows: array de {line, name, guardian_name, guardian_phone, class_group_id, birth_date}
--   (class_group_id e birth_date podem ser nulos; birth_date em ISO). Já validadas pela API.
-- p_rejected: array de {line, code} das linhas que o dono deixou com erro na prévia. Só contam
--   e vão para imports.errors.
-- Devolve {import_id, results: [{line, status, code?}]}, status created, already_registered ou
-- error (com code). Erros de uma linha nunca desfazem as outras.
-- security invoker: o RLS e o create_student valem para o usuário que importa.
create function public.import_students(
  p_school_id uuid,
  p_source text,
  p_rows jsonb,
  p_rejected jsonb default '[]'
)
returns jsonb
language plpgsql
security invoker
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
  v_ok integer := 0;
  v_skipped integer := 0;
  v_results jsonb := '[]';
  v_errors jsonb := coalesce(p_rejected, '[]');
  v_import_id uuid;
begin
  if not public.is_member(p_school_id, array['owner', 'admin']) then
    raise exception 'Só o dono ou um administrador pode importar alunos.'
      using errcode = '42501';
  end if;

  -- Formato do pedido. Nenhuma mensagem leva o conteúdo das linhas.
  if p_source is null or p_source not in ('csv', 'xlsx', 'paste')
    or pg_catalog.jsonb_typeof(p_rows) is distinct from 'array'
    or not public.is_import_errors(v_errors)
    or exists (
      select 1
      from pg_catalog.jsonb_array_elements(p_rows) as r(item)
      where pg_catalog.jsonb_typeof(r.item) <> 'object'
        or pg_catalog.jsonb_typeof(r.item -> 'line') is distinct from 'number'
        or (r.item ->> 'line') !~ '^[1-9][0-9]{0,6}$'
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

  -- Cada número de linha uma vez só, contando as recusadas.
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

  -- Duas importações da mesma escola ao mesmo tempo (dois cliques, duas abas) rodam uma depois
  -- da outra: a segunda enxerga os alunos da primeira e marca como já cadastrados.
  perform pg_catalog.pg_advisory_xact_lock(
    pg_catalog.hashtext('import_students'),
    pg_catalog.hashtext(p_school_id::text)
  );

  for v_row in select r.item from pg_catalog.jsonb_array_elements(p_rows) as r(item) loop
    v_line := (v_row ->> 'line')::integer;
    v_code := null;

    -- Bloco com exception = ponto de salvamento: o que esta linha gravou se desfaz só nela.
    begin
      if exists (
        select 1
        from public.guardians g
        join public.students s on s.guardian_id = g.id and s.school_id = g.school_id
        where g.school_id = p_school_id
          and g.phone = v_row ->> 'guardian_phone'
          and public.normalize_person_name(s.name) = public.normalize_person_name(v_row ->> 'name')
      ) then
        v_status := 'already_registered';
      else
        perform public.create_student(
          p_school_id,
          v_row ->> 'name',
          v_row ->> 'guardian_name',
          v_row ->> 'guardian_phone',
          (v_row ->> 'class_group_id')::uuid,
          (v_row ->> 'birth_date')::date
        );
        v_status := 'created';
      end if;
    exception
      when others then
        -- Só o SQLSTATE e o hint (códigos fixos das nossas funções). message e detail podem
        -- trazer o que foi digitado e não são lidos.
        get stacked diagnostics v_state = returned_sqlstate, v_hint = pg_exception_hint;
        v_status := 'error';
        v_code := case
          when v_hint ~ '^[a-z_]{1,40}$' then v_hint
          when v_state = '23503' then 'class_group_not_found'
          when v_state = '42501' then 'permission_denied'
          when v_state in ('23502', '23514', '22P02', '22007', '22008', '22001') then 'invalid_data'
          else 'unknown'
        end;
    end;

    if v_status = 'created' then
      v_ok := v_ok + 1;
    elsif v_status = 'already_registered' then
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

  -- Erros em ordem de linha, para o histórico ler como a planilha.
  select coalesce(pg_catalog.jsonb_agg(e.item order by (e.item ->> 'line')::integer), '[]')
  into v_errors
  from pg_catalog.jsonb_array_elements(v_errors) as e(item);

  insert into public.imports (
    school_id, source, rows_total, rows_ok, rows_skipped, rows_error, errors
  )
  values (
    p_school_id, p_source, v_total, v_ok, v_skipped, v_total - v_ok - v_skipped, v_errors
  )
  returning id into v_import_id;

  return pg_catalog.jsonb_build_object('import_id', v_import_id, 'results', v_results);
end;
$$;

revoke execute on function public.import_students(uuid, text, jsonb, jsonb) from public, anon;
grant execute on function public.import_students(uuid, text, jsonb, jsonb) to authenticated;
