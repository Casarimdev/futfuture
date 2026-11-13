# system

Único lugar da API onde a **service role** do Supabase pode ser usada: webhooks de pagamento e jobs agendados.

Regras:

- Todo acesso com a service role filtra `school_id` explicitamente e tem teste.
- Requisições de usuário nunca passam por aqui: elas usam o token do próprio usuário.
- O cliente com a service role nasce só em `supabaseAdmin.ts` (`createAdminClient`, que lê a `SUPABASE_SECRET_KEY`).
- Log só com ids, datas, códigos e contagens. Nunca nome, telefone ou CPF, nem `message`/`details` do banco.

## Jobs (`jobs/`)

| Job | O que faz |
| --- | --- |
| `generate-monthly-invoices` | Cria as cobranças do mês (no fuso de cada escola) com `planMonthlyInvoices` (`packages/shared`). Insere em lotes de 500 com `ON CONFLICT DO NOTHING` na trava (`student_id`, `reference_month`); lote recusado é repetido aluno por aluno, e o recusado vai para o log com `student_id` e o código |
| `mark-overdue` | `pending` com vencimento antes de hoje (no fuso da escola) vira `overdue` |

Os dois podem rodar duas vezes seguidas: a segunda não cria nem muda nada. Uma escola com erro não impede as outras.

À mão (o agendamento fica para a tarefa 25):

```bash
pnpm --filter @futfuture/api job generate-monthly-invoices --school <id>   # uma ou mais escolas
pnpm --filter @futfuture/api job mark-overdue --all                        # todas: precisa dizer --all
```

Testes: `apps/api/test/jobs.test.ts` (loja em memória) e `supabase/tests/invoice-jobs.test.ts` (no banco de dev, só com as escolas de teste).
