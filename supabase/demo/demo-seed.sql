-- Tarefa 28: dados de demonstração. SÓ NO PROJETO DE DEV, NUNCA EM PRODUÇÃO.
-- Passo a passo em supabase/demo/README.md. Desfazer: supabase/demo/demo-clear.sql.
--
-- Rodado à mão no SQL Editor do Supabase (fora de supabase/migrations: a CLI nunca aplica).
-- Para os alunos e turmas que já existem na escola, gera 6 semanas de treinos até ontem (a
-- chamada de hoje fica para a demo), com alguns cancelados por chuva, e as chamadas deles:
-- sequências longas, 2 ou 3 sumidos, presença de 85% a 95% por semana e faltas justificadas
-- esparsas. Espalha students.created_at pelos últimos meses (só 3 a 5 alunos no mês atual) e
-- antecipa enrollments.start_date para antes do primeiro treino gerado.
--
-- Dado real não é tocado: treino com chamada real e treino cancelado ficam de fora; treino que
-- já existe sem chamada nenhuma (só aberto na tela de chamada) ganha as chamadas, sem mudar o
-- treino. As chamadas reais da janela
-- entram na escolha dos papéis, para o início bater: sumido só é quem não veio nem justificou
-- nas chamadas reais que estão entre as 2 últimas de cada turma dele; sequência longa só é quem
-- estava presente em todas as chamadas reais da janela.
--
-- Exceção registrada às regras do banco: os gatilhos sessions_check e attendance_check recusam
-- treino e chamada com mais de 7 dias, então ficam desligados durante a carga. Tudo roda num
-- bloco do só, que é uma transação: se der erro em qualquer ponto, o Postgres desfaz tudo,
-- inclusive o desligamento, e os gatilhos continuam ligados. No fim do bloco eles são ligados de
-- novo e conferidos. As FKs e os checks das tabelas continuam valendo durante a carga.
--
-- O que o seed cria ou muda fica registrado em demo_seed.log (schema fora da API, sem acesso
-- para anon e authenticated), que o demo-clear.sql usa para desfazer exatamente isso.
-- Escolhas "aleatórias" saem de hashtext(id): rodar de novo na mesma escola e no mesmo dia dá o
-- mesmo resultado.

do $seed$
declare
  -- =========================================================================================
  -- Cole aqui, entre as aspas, o id da escola de demonstração (veja o README):
  v_school_text constant text := '740ce14a-b94d-4ebf-bd16-7a8b098ed2f1';
  -- =========================================================================================

  -- Quantos de cada papel (usa menos se a escola não tiver candidatos).
  c_missing constant int := 3;
  c_streak constant int := 5;
  c_new constant int := 4;
  -- Semanas de treinos geradas, até ontem.
  c_weeks constant int := 6;

  v_school_id uuid;
  v_tz text;
  v_today date;
  v_from date;
  v_to date;
  v_month_start date;
  v_sessions int;
  v_cancelled int;
  v_filled int;
  v_attendance int;
  v_students int;
  v_enrollments int;
  v_missing int;
  v_streak int;
  v_new int;
  v_new_month int;
  v_percent numeric;
  v_missing_list text;
  v_streak_list text;
  v_warnings text[] := array[]::text[];
begin
  -- -----------------------------------------------------------------------------------------
  -- Conferências antes de mexer em qualquer coisa
  -- -----------------------------------------------------------------------------------------

  if btrim(v_school_text) !~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$' then
    raise exception 'Falta o id da escola. Cole o id entre as aspas de v_school_text, no topo do arquivo, e rode de novo.';
  end if;
  v_school_id := btrim(v_school_text)::uuid;

  select s.timezone into v_tz from public.schools s where s.id = v_school_id;
  if v_tz is null then
    raise exception 'Não existe escola com esse id neste projeto. Confira o id (veja o README) e rode de novo.';
  end if;

  if exists (select 1 from pg_catalog.pg_namespace n where n.nspname = 'demo_seed') then
    raise exception 'O seed já rodou neste projeto (existe o schema demo_seed). Rode o demo-clear.sql antes de rodar o seed de novo.';
  end if;

  v_today := (now() at time zone v_tz)::date;
  v_to := v_today - 1;
  v_from := v_today - 7 * c_weeks;
  v_month_start := date_trunc('month', v_today)::date;

  -- Matrículas abertas de alunos ativos em turmas ativas: quem entra na chamada gerada.
  create temp table demo_enr on commit drop as
  select e.id, e.student_id, e.class_group_id, e.start_date
  from public.enrollments e
  join public.students st on st.id = e.student_id and st.active
  join public.class_groups c on c.id = e.class_group_id and c.active
  where e.school_id = v_school_id and e.end_date is null;

  if not exists (select 1 from demo_enr) then
    raise exception 'A escola não tem aluno ativo matriculado em turma ativa. Cadastre turmas e alunos e rode de novo.';
  end if;

  -- -----------------------------------------------------------------------------------------
  -- O que já existe (chamadas reais) e o que vai ser gerado
  -- -----------------------------------------------------------------------------------------

  -- Alunos ativos (todos contam no "N novos este mês"). ord: ordem fixa e embaralhada.
  create temp table demo_st on commit drop as
  select
    st.id,
    st.name,
    st.created_at,
    row_number() over (order by md5(st.id::text)) as ord,
    exists (select 1 from demo_enr d where d.student_id = st.id) as enrolled,
    'normal'::text as role,
    null::date as join_date
  from public.students st
  where st.school_id = v_school_id and st.active;

  -- Treinos reais com chamada feita (qualquer data).
  create temp table demo_real_taken on commit drop as
  select s.id, s.class_group_id, s.date
  from public.sessions s
  where s.school_id = v_school_id
    and not s.cancelled
    and exists (select 1 from public.attendance a where a.session_id = s.id);

  -- Chamadas reais da janela (até hoje, inclusive).
  create temp table demo_real_att on commit drop as
  select a.student_id, a.session_id, a.status
  from public.attendance a
  join public.sessions s on s.id = a.session_id
  where a.school_id = v_school_id and s.date between v_from and v_today;

  -- Treinos a preencher, de v_from até ontem, em turmas ativas:
  -- - novos (existing = false): dias de treino sem treino nenhum; ~5% cancelados por chuva,
  --   nunca nos últimos 7 dias;
  -- - existentes sem chamada (existing = true): treino não cancelado que só foi aberto na tela
  --   de chamada. O seed grava as chamadas nele e não mexe no treino.
  -- Treino com chamada real e treino cancelado ficam de fora.
  create temp table demo_gen on commit drop as
  select
    gen_random_uuid() as id,
    false as existing,
    c.id as class_group_id,
    v_from + i as date,
    c.end_time,
    (v_from + i < v_today - 7
      and (hashtext(c.id::text || (v_from + i)::text)::bigint + 2147483648) % 100 < 5) as cancelled
  from public.class_groups c
  cross join generate_series(0, v_to - v_from) as i
  where c.school_id = v_school_id
    and c.active
    and extract(dow from v_from + i)::smallint = any (c.weekdays)
    and not exists (
      select 1 from public.sessions s where s.class_group_id = c.id and s.date = v_from + i
    )
  union all
  select s.id, true, s.class_group_id, s.date, c.end_time, false
  from public.sessions s
  join public.class_groups c on c.id = s.class_group_id and c.active
  where s.school_id = v_school_id
    and s.date between v_from and v_to
    and not s.cancelled
    and not exists (select 1 from public.attendance a where a.session_id = s.id);

  -- As 2 últimas chamadas de cada turma depois da carga (como o app calcula os sumidos): as
  -- geradas não canceladas junto com as reais.
  create temp table demo_last_two on commit drop as
  select x.class_group_id, x.session_id, x.generated
  from (
    select
      t.*,
      row_number() over (partition by t.class_group_id order by t.date desc) as rn
    from (
      select g.class_group_id, g.id as session_id, g.date, true as generated
      from demo_gen g
      where not g.cancelled
      union all
      select r.class_group_id, r.id, r.date, false
      from demo_real_taken r
    ) t
  ) x
  where x.rn <= 2;

  -- -----------------------------------------------------------------------------------------
  -- Papéis
  -- -----------------------------------------------------------------------------------------

  -- Sumidos: em nenhuma turma aberta veio ou justificou numa chamada real das 2 últimas, e em
  -- pelo menos uma turma as 2 últimas são geradas (vão ser falta) ou reais com falta comum.
  update demo_st set role = 'missing'
  where id in (
    select st.id
    from demo_st st
    where st.enrolled
      and not exists (
        select 1
        from demo_enr e
        join demo_last_two l on l.class_group_id = e.class_group_id and not l.generated
        join demo_real_att ra on ra.session_id = l.session_id and ra.student_id = st.id
        where e.student_id = st.id and ra.status in ('present', 'excused')
      )
      and exists (
        select 1
        from demo_enr e
        where e.student_id = st.id
          and (select count(*) from demo_last_two l where l.class_group_id = e.class_group_id) = 2
          and not exists (
            select 1
            from demo_last_two l
            left join demo_real_att ra on ra.session_id = l.session_id and ra.student_id = st.id
            where l.class_group_id = e.class_group_id
              and not l.generated
              and ra.status is distinct from 'absent'
          )
      )
    order by st.ord
    limit c_missing
  );
  get diagnostics v_missing = row_count;

  -- Sequências longas: presentes em todas as chamadas reais da janela; os com mais treinos.
  update demo_st set role = 'streak'
  where id in (
    select st.id
    from demo_st st
    where st.enrolled
      and st.role = 'normal'
      and not exists (
        select 1 from demo_real_att ra where ra.student_id = st.id and ra.status <> 'present'
      )
    order by
      (select count(*)
       from demo_enr e
       join demo_gen g on g.class_group_id = e.class_group_id and not g.cancelled
       where e.student_id = st.id)
      + (select count(*) from demo_real_att ra where ra.student_id = st.id) desc,
      st.ord
    limit c_streak
  );
  get diagnostics v_streak = row_count;

  -- Novos este mês: dos que sobraram, de preferência com turma.
  update demo_st set role = 'new'
  where id in (
    select st.id
    from demo_st st
    where st.role = 'normal'
    order by st.enrolled desc, st.ord
    limit c_new
  );
  get diagnostics v_new = row_count;

  if v_missing < 2 then
    v_warnings := v_warnings || format(
      'Só deu para fazer %s sumido(s): os outros alunos vieram ou justificaram nas últimas chamadas reais.',
      v_missing);
  end if;
  if v_streak < c_streak then
    v_warnings := v_warnings || format(
      'Só deu para fazer %s aluno(s) de sequência longa: os outros faltaram ou justificaram numa chamada real.',
      v_streak);
  end if;
  if v_new < 3 then
    v_warnings := v_warnings || format('Só deu para fazer %s aluno(s) novo(s) este mês.', v_new);
  end if;

  -- Data de entrada: os novos num dia deste mês até ontem (nunca depois da matrícula que já
  -- existe); os outros espalhados pelos 4 meses antes do primeiro treino gerado.
  update demo_st st set join_date = case
    when st.role = 'new' then least(
      case
        when v_to >= v_month_start then v_month_start
          + ((hashtext(st.id::text || ':entrada')::bigint + 2147483648) % (v_to - v_month_start + 1))::int
        else v_today
      end,
      (select min(e.start_date) from demo_enr e where e.student_id = st.id)
    )
    else v_from - 1 - ((hashtext(st.id::text || ':entrada')::bigint + 2147483648) % 120)::int
  end;

  -- -----------------------------------------------------------------------------------------
  -- Registro (para o demo-clear.sql)
  -- -----------------------------------------------------------------------------------------

  create schema demo_seed;
  comment on schema demo_seed is
    'Tarefa 28: registro do supabase/demo/demo-seed.sql. O demo-clear.sql desfaz e apaga.';
  revoke all on schema demo_seed from public, anon, authenticated;

  create table demo_seed.log (
    -- session: treino criado pelo seed (o clear apaga o treino e as chamadas);
    -- session_attendance: treino que já existia sem chamada (o clear apaga só as chamadas).
    kind text not null
      check (kind in ('session', 'session_attendance', 'student', 'enrollment')),
    row_id uuid not null,
    school_id uuid not null,
    old_created_at timestamptz,
    old_start_date date,
    primary key (kind, row_id)
  );
  revoke all on demo_seed.log from public, anon, authenticated;

  create table demo_seed.summary (
    ord int primary key,
    item text not null,
    value text not null
  );
  revoke all on demo_seed.summary from public, anon, authenticated;

  -- -----------------------------------------------------------------------------------------
  -- Alunos e matrículas (sem gatilho envolvido: o de students só olha a coluna active, e o de
  -- enrollments aceita a nova data numa matrícula aberta de aluno e turma ativos)
  -- -----------------------------------------------------------------------------------------

  insert into demo_seed.log (kind, row_id, school_id, old_created_at)
  select 'student', st.id, v_school_id, st.created_at
  from demo_st st;

  update public.students s
  set created_at = case
    when d.role = 'new' then (d.join_date + time '12:00') at time zone v_tz
    else least(s.created_at, (d.join_date + time '12:00') at time zone v_tz)
  end
  from demo_st d
  where s.id = d.id;
  get diagnostics v_students = row_count;

  insert into demo_seed.log (kind, row_id, school_id, old_start_date)
  select 'enrollment', e.id, v_school_id, e.start_date
  from demo_enr e
  join demo_st st on st.id = e.student_id
  where e.start_date > st.join_date;

  update public.enrollments en
  set start_date = st.join_date
  from demo_enr e
  join demo_st st on st.id = e.student_id
  where en.id = e.id and e.start_date > st.join_date;
  get diagnostics v_enrollments = row_count;

  update demo_enr e
  set start_date = st.join_date
  from demo_st st
  where st.id = e.student_id and e.start_date > st.join_date;

  -- -----------------------------------------------------------------------------------------
  -- Treinos e chamadas, com os dois gatilhos desligados só aqui
  -- -----------------------------------------------------------------------------------------

  alter table public.sessions disable trigger sessions_check;
  alter table public.attendance disable trigger attendance_check;

  insert into public.sessions (id, created_at, school_id, class_group_id, date, cancelled, cancel_reason)
  select
    g.id,
    (g.date + g.end_time) at time zone v_tz,
    v_school_id,
    g.class_group_id,
    g.date,
    g.cancelled,
    case when g.cancelled then 'Chuva' end
  from demo_gen g
  where not g.existing;
  get diagnostics v_sessions = row_count;
  select count(*) into v_cancelled from demo_gen g where g.cancelled;
  select count(*) into v_filled from demo_gen g where g.existing;

  insert into demo_seed.log (kind, row_id, school_id)
  select case when g.existing then 'session_attendance' else 'session' end, g.id, v_school_id
  from demo_gen g;

  -- Status: sequência sempre presente; sumido falta nas 2 últimas chamadas de cada turma; os
  -- demais vêm às 2 últimas (para não virar sumido por acaso). No resto, presença sorteada por
  -- semana entre 85% e 95%; de quem não veio, 1 em 4 justifica.
  -- marked_by nulo: chamada de verdade sempre tem quem salvou.
  insert into public.attendance (created_at, school_id, session_id, student_id, status, marked_by, marked_at)
  select
    (g.date + g.end_time) at time zone v_tz,
    v_school_id,
    g.id,
    e.student_id,
    case
      when st.role = 'streak' then 'present'
      when l.session_id is not null and st.role = 'missing' then 'absent'
      when l.session_id is not null then 'present'
      when (hashtext(e.student_id::text || g.id::text)::bigint + 2147483648) % 1000
        < 850 + (hashtext(v_school_id::text || ':semana:' || ((g.date - v_from) / 7)::text)::bigint
          + 2147483648) % 101
        then 'present'
      when (hashtext(e.student_id::text || g.id::text || ':justificada')::bigint + 2147483648) % 4 = 0
        then 'excused'
      else 'absent'
    end,
    null,
    (g.date + g.end_time) at time zone v_tz
  from demo_gen g
  join demo_enr e on e.class_group_id = g.class_group_id and e.start_date <= g.date
  join demo_st st on st.id = e.student_id
  left join demo_last_two l on l.session_id = g.id
  where not g.cancelled;
  get diagnostics v_attendance = row_count;

  alter table public.sessions enable trigger sessions_check;
  alter table public.attendance enable trigger attendance_check;

  if exists (
    select 1
    from pg_catalog.pg_trigger t
    where t.tgrelid in ('public.sessions'::regclass, 'public.attendance'::regclass)
      and t.tgname in ('sessions_check', 'attendance_check')
      and t.tgenabled <> 'O'
  ) then
    raise exception 'Os gatilhos não voltaram a ficar ligados. Nada foi gravado; avise antes de rodar de novo.';
  end if;

  -- -----------------------------------------------------------------------------------------
  -- Conferência: sumidos e maiores sequências calculados de novo pela regra do app
  -- (missingStudents e topStreaks em packages/shared), com tudo o que está no banco agora
  -- -----------------------------------------------------------------------------------------

  -- Presenças de quem o início considera: alunos ativos com matrícula aberta. rn 1 = a mais recente.
  create temp table demo_hist on commit drop as
  select
    a.student_id,
    a.status,
    row_number() over (
      partition by a.student_id
      order by s.date desc, c.start_time desc, s.class_group_id desc
    ) as rn
  from public.attendance a
  join public.sessions s on s.id = a.session_id
  join public.class_groups c on c.id = s.class_group_id
  where a.school_id = v_school_id
    and a.student_id in (
      select e.student_id
      from public.enrollments e
      join public.students st on st.id = e.student_id and st.active
      where e.school_id = v_school_id and e.end_date is null
    );

  with
  cut as (
    select
      h.student_id,
      min(h.rn) filter (where h.status = 'absent') as absent_rn
    from demo_hist h
    group by h.student_id
  ),
  streaks as (
    select
      h.student_id,
      count(*) filter (where h.status = 'present' and (c.absent_rn is null or h.rn < c.absent_rn))
        as streak_len
    from demo_hist h
    join cut c on c.student_id = h.student_id
    group by h.student_id
  ),
  top as (
    select s.name, k.streak_len
    from streaks k
    join public.students s on s.id = k.student_id
    where k.streak_len >= 1
    order by k.streak_len desc, s.name
    limit 5
  )
  select string_agg(format('%s (%s)', t.name, t.streak_len), ', ' order by t.streak_len desc, t.name)
  into v_streak_list
  from top t;

  with
  open_sc as (
    select distinct e.student_id, e.class_group_id
    from public.enrollments e
    join public.students st on st.id = e.student_id and st.active
    where e.school_id = v_school_id and e.end_date is null
  ),
  taken as (
    select
      s.id,
      s.class_group_id,
      row_number() over (partition by s.class_group_id order by s.date desc) as rn
    from public.sessions s
    where s.school_id = v_school_id
      and exists (select 1 from public.attendance a where a.session_id = s.id)
  ),
  verdict as (
    select
      o.student_id,
      coalesce(bool_or(a.status in ('present', 'excused')), false) as came,
      count(t.id) = 2 and coalesce(bool_and(coalesce(a.status = 'absent', false)), false) as missed
    from open_sc o
    left join taken t on t.class_group_id = o.class_group_id and t.rn <= 2
    left join public.attendance a on a.session_id = t.id and a.student_id = o.student_id
    group by o.student_id, o.class_group_id
  ),
  missing as (
    select v.student_id
    from verdict v
    group by v.student_id
    having not bool_or(v.came) and bool_or(v.missed)
  ),
  trail_count as (
    select
      m.student_id,
      coalesce(min(h.rn) filter (where h.status <> 'absent') - 1, count(h.rn)) as missed_count
    from missing m
    left join demo_hist h on h.student_id = m.student_id
    group by m.student_id
  )
  select string_agg(
    format('%s (faltou às %s últimas)', s.name, tr.missed_count),
    ', ' order by tr.missed_count desc, s.name
  )
  into v_missing_list
  from trail_count tr
  join public.students s on s.id = tr.student_id;

  select count(*) into v_new_month
  from public.students s
  where s.school_id = v_school_id
    and s.active
    and date_trunc('month', s.created_at at time zone v_tz)::date = v_month_start;

  select round(100.0 * count(*) filter (where a.status = 'present') / nullif(count(*), 0), 1)
  into v_percent
  from public.attendance a
  join demo_gen g on g.id = a.session_id;

  -- -----------------------------------------------------------------------------------------
  -- Resumo (o select no fim do arquivo mostra no SQL Editor)
  -- -----------------------------------------------------------------------------------------

  insert into demo_seed.summary (ord, item, value) values
    (1, 'Escola', v_school_id::text),
    (2, 'Hoje no fuso da escola', to_char(v_today, 'DD/MM/YYYY')),
    (3, 'Treinos gerados', format('%s, de %s a %s (dias que já tinham treino não ganharam outro)',
      v_sessions, to_char(v_from, 'DD/MM'), to_char(v_to, 'DD/MM'))),
    (4, 'Treinos existentes preenchidos', format('%s (já existiam sem chamada)', v_filled)),
    (5, 'Cancelados por chuva', v_cancelled::text),
    (6, 'Chamadas geradas', format('%s (%s%% presentes)', v_attendance, coalesce(v_percent, 0))),
    (7, 'Alunos com data de cadastro mudada', v_students::text),
    (8, 'Matrículas com início antecipado', v_enrollments::text),
    (9, 'Novos este mês (o cartão do início)', v_new_month::text),
    (10, 'Sumidos (pela regra do app)', coalesce(v_missing_list, 'nenhum')),
    (11, '5 maiores sequências (pela regra do app)', coalesce(v_streak_list, 'nenhuma')),
    (12, 'Avisos', coalesce(nullif(array_to_string(v_warnings, ' '), ''), 'nenhum'));

  raise notice 'Seed da demonstração gravado. Sumidos: %. Maiores sequências: %.',
    coalesce(v_missing_list, 'nenhum'), coalesce(v_streak_list, 'nenhuma');
end;
$seed$;

select item as "O que", value as "Resultado" from demo_seed.summary order by ord;
