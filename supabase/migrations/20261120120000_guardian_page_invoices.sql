-- Tarefa 17, bloco 2: cobranças na página do responsável.

-- A página lê as cobranças pelo responsável; hoje não há índice por ele.
create index invoices_guardian_id_idx on public.invoices (guardian_id, due_date);

-- Cobranças do responsável do link: as em aberto (pendentes e atrasadas, de qualquer mês, com
-- o Pix) e os últimos 12 pagamentos. Canceladas não aparecem. Só o primeiro nome do aluno;
-- nada de método, provedor, id da cobrança no provedor, quem deu baixa ou datas internas.
-- `today` no fuso da escola: o app mostra a pendente vencida como atrasada (effectiveStatus).
-- null quando o link não vale. Só a service role executa (a rota da página, na API).
create function public.guardian_page_invoices(p_token text)
returns jsonb
language plpgsql
stable
set search_path = ''
as $$
declare
  v_guardian_id uuid;
  v_school_id uuid;
begin
  select r.guardian_id, r.school_id into v_guardian_id, v_school_id
  from public.guardian_link_resolve(p_token) r;

  if v_guardian_id is null then
    return null;
  end if;

  return (
    with inv as materialized (
      select i.id, i.student_id, i.reference_month, i.due_date, i.amount_cents, i.status,
             i.pix_copy_paste, i.pix_expires_at, i.paid_at, i.paid_amount_cents
      from public.invoices i
      where i.guardian_id = v_guardian_id
        and i.school_id = v_school_id
        and i.status in ('pending', 'overdue', 'paid', 'paid_manual')
    ),
    names as materialized (
      select st.id, pg_catalog.substring(st.name, '\S+') as first_name
      from public.students st
      where st.school_id = v_school_id and st.id in (select inv.student_id from inv)
    ),
    paid as (
      select inv.* from inv
      where inv.status in ('paid', 'paid_manual')
      order by inv.paid_at desc, inv.id
      limit 12
    )
    select pg_catalog.jsonb_build_object(
      'today', pg_catalog.timezone(s.timezone, pg_catalog.now())::date,
      'open', coalesce((
        select pg_catalog.jsonb_agg(
          pg_catalog.jsonb_build_object(
            'id', inv.id,
            'studentFirstName', n.first_name,
            'referenceMonth', inv.reference_month,
            'dueDate', inv.due_date,
            'amountCents', inv.amount_cents,
            'status', inv.status,
            'pixCopyPaste', inv.pix_copy_paste,
            'pixExpiresAt', inv.pix_expires_at
          )
          order by inv.due_date, n.first_name, inv.id
        )
        from inv join names n on n.id = inv.student_id
        where inv.status in ('pending', 'overdue')
      ), '[]'::jsonb),
      'paid', coalesce((
        select pg_catalog.jsonb_agg(
          pg_catalog.jsonb_build_object(
            'id', paid.id,
            'studentFirstName', n.first_name,
            'referenceMonth', paid.reference_month,
            'amountCents', coalesce(paid.paid_amount_cents, paid.amount_cents),
            'paidAt', paid.paid_at
          )
          order by paid.paid_at desc, paid.id
        )
        from paid join names n on n.id = paid.student_id
      ), '[]'::jsonb)
    )
    from public.schools s
    where s.id = v_school_id
  );
end;
$$;

revoke execute on function public.guardian_page_invoices(text) from public, anon, authenticated;
grant execute on function public.guardian_page_invoices(text) to service_role;
