-- Tarefa 11 (correção): invoices_provider_paid aceitava status 'paid' com method nulo.
-- Em SQL, um check cujo resultado é NULL passa: com method nulo, "method in ('pix',
-- 'pix_automatic')" dá NULL, a expressão inteira dá NULL e a linha entrava. Achado pelo teste
-- de banco (supabase/tests/payments.test.ts). O record_payment_event sempre grava method = 'pix';
-- só um update direto pela service role chegava a essa linha.
--
-- Recria o check com cada coluna que pode estar vazia conferida antes por "is not null", para
-- o resultado nunca ser NULL numa cobrança paga. Conferido antes no dev: nenhuma cobrança
-- 'paid' com method nulo.

alter table public.invoices drop constraint invoices_provider_paid;

-- Paga pelo provedor: por Pix, com a cobrança no provedor e o valor exato.
alter table public.invoices add constraint invoices_provider_paid check (
  status <> 'paid'
  or (method is not null
      and method in ('pix', 'pix_automatic')
      and provider_charge_id is not null
      and paid_amount_cents is not null
      and paid_amount_cents = amount_cents)
);
