# system

Único lugar da API onde a **service role** do Supabase pode ser usada: webhooks de pagamento e jobs agendados. O provedor de pagamento em si (`../payments/`) não fala com o banco.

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
| `send-reminders` | Lembretes de cobrança e aviso de pagamento confirmado da tarefa 14 (`notifications/`): reserva cada envio no banco (`claim_notifications`) antes de mandar pelo `NOTIFICATION_SENDER` (só `fake`) e grava o resultado. Falha fica `failed` e não se repete |
| `send-announcements` | Comunicados agendados da tarefa 16 (`notifications/sendAnnouncements.ts`): manda os que já podem sair, só das 08:00 às 21:00 no fuso da escola, pela mesma reserva no banco da rota (`claim_announcement`, uma vez por responsável e canal). Falha fica `failed` e não se repete |
| `create-pix-charges` | Cria no provedor (`PAYMENT_PROVIDER`) o Pix das cobranças em aberto que ainda não têm, até 500 por escola por rodada (`payments/createPixCharges.ts`). O `generate-monthly-invoices` roda este passo logo depois de inserir |

Todos podem rodar duas vezes seguidas: a segunda não cria nem muda nada. Uma escola com erro não impede as outras.

À mão (o agendamento fica para a tarefa 25):

```bash
pnpm --filter @futfuture/api job generate-monthly-invoices --school <id>   # uma ou mais escolas
pnpm --filter @futfuture/api job mark-overdue --all                        # todas: precisa dizer --all
pnpm --filter @futfuture/api job create-pix-charges --school <id>          # só o Pix (repete o que falhou)
pnpm --filter @futfuture/api job send-reminders --all                      # lembretes e aviso de pago de hoje
pnpm --filter @futfuture/api job send-announcements --all                  # comunicados agendados que já podem sair
```

## Webhook de pagamento (`webhooks/`)

`POST /webhooks/payments/:provider`, sem login (ver "Webhook" em `docs/arquitetura.md`). A assinatura é validada sobre o corpo cru antes de tudo (401, nada gravado). Depois, `record_payment_event` grava o evento e dá baixa numa transação; o mesmo evento duas vezes devolve `duplicate` e não muda nada. O `server.ts` liga a rota com `createPaymentWebhookDeps()`; sem `PAYMENT_PROVIDER=fake` e `PAYMENT_WEBHOOK_SECRET` (32+ caracteres) no `.env`, a API não sobe.

## Simulador (`payments/simulatePayment.ts`, só desenvolvimento)

Com o `pnpm dev` rodando:

```bash
pnpm --filter @futfuture/api payment:simulate --invoice <id>              # paga com o valor da cobrança
pnpm --filter @futfuture/api payment:simulate --invoice <id> --repeat     # o mesmo evento duas vezes
pnpm --filter @futfuture/api payment:simulate --invoice <id> --amount 1   # valor diferente: amount_mismatch
```

O comando mostra o status HTTP de cada envio e o `outcome` gravado (o do primeiro envio). O `duplicate` do segundo aparece no log da API.

Testes: `apps/api/test/jobs.test.ts`, `createPixCharges.test.ts`, `paymentWebhook.test.ts` e `fakeProvider.test.ts` (sem banco), e `supabase/tests/invoice-jobs.test.ts` e `payments.test.ts` (no banco de dev, só com as escolas de teste).
