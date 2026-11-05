-- Tarefa 7: corrige a migração 20261104180000_students.
-- greatest() é uma construção do SQL, não uma função do pg_catalog: escrito como
-- pg_catalog.greatest, dava erro 42883 ao encerrar qualquer matrícula, e por isso também ao
-- inativar aluno e ao arquivar turma (mesmo sem alunos).
--
-- A data de encerramento passa a ser decidida só no gatilho de enrollments
-- (o maior entre o início e hoje no fuso da escola). As outras funções só mandam hoje.
-- create or replace mantém os grants e revokes de cada função.

create or replace function public.enrollments_check_open()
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
      new.end_date := greatest(new.start_date, public.school_today(new.school_id));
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

-- Aluno inativado: encerra as matrículas abertas dele (o gatilho de enrollments põe a data).
create or replace function public.students_close_enrollments()
returns trigger
language plpgsql
security invoker
set search_path = ''
as $$
begin
  update public.enrollments e
  set end_date = public.school_today(new.school_id)
  where e.student_id = new.id and e.end_date is null;
  return null;
end;
$$;

-- Turma arquivada: encerra as matrículas abertas dela. Reativar não reabre.
create or replace function public.class_groups_close_enrollments()
returns trigger
language plpgsql
security invoker
set search_path = ''
as $$
begin
  update public.enrollments e
  set end_date = public.school_today(new.school_id)
  where e.class_group_id = new.id and e.end_date is null;
  return null;
end;
$$;

-- Encerra hoje a matrícula aberta do aluno na turma.
create or replace function public.close_enrollment(
  p_school_id uuid,
  p_student_id uuid,
  p_class_group_id uuid
)
returns void
language plpgsql
security invoker
set search_path = ''
as $$
begin
  update public.enrollments e
  set end_date = public.school_today(p_school_id)
  where e.student_id = p_student_id
    and e.class_group_id = p_class_group_id
    and e.end_date is null;
  if not found then
    raise exception 'O aluno não está nesta turma.'
      using errcode = 'P0001', hint = 'not_enrolled';
  end if;
end;
$$;
