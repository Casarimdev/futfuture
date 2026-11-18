# Arquitetura

## Visão geral

```
   App Expo (dono, treinador)        Página do responsável (web, sem login obrigatório*)
              │                                   │
              ▼                                   ▼
   ┌───────────────────────────────────────────────────────────┐
   │ Supabase Auth (login)                                     │
   └───────────────────────────────────────────────────────────┘
              │ token do usuário                  │ link assinado
              ▼                                   ▼
   ┌──────────────────────┐            ┌──────────────────────────┐
   │ Supabase (Postgres)  │◀───────────│ API Fastify              │
   │ RLS por school_id    │            │ regras, pagamentos, jobs │
   └──────────────────────┘            └──────────────────────────┘
                                              │        ▲
                                              ▼        │ webhooks assinados
                                   ┌──────────────────────────────┐
                                   │ Provedor de pagamento (Pix)  │
                                   │ Provedor de WhatsApp / e-mail│
                                   └──────────────────────────────┘
```

\* O responsável acessa por um link pessoal com token de uso limitado. Login completo do responsável fica para a Fase 2.

### Web do dono e do treinador no próprio Expo (decidido em 05/11/2026)

A versão web do app do dono e do treinador continua sendo o mesmo app Expo (Expo Router com React Native Web), não um app web separado. Motivo: não há tempo para manter dois apps antes da demo e do piloto, e o Expo na web chega ao nível do desenho da direção A (menu lateral, topo, cartões, busca com Ctrl K). As diferenças de tela larga ficam no próprio app (`useLayoutMode`: menu lateral na web larga, barra inferior abaixo de 768 px). Rever se a web precisar de algo que o React Native Web não faça bem (SEO, páginas públicas pesadas).

**Modo demonstração:** `EXPO_PUBLIC_DEMO_MODE=true` (só no `.env` de desenvolvimento) liga a fonte fictícia do `FinanceSummary` nos cartões de dinheiro do início (`apps/app/src/finance/demoFinance.ts`, nada vai para o banco) e esconde o catálogo de componentes. A fonte real do financeiro entra na tarefa 10; o build de produção vai recusar o modo ligado (tarefa 25).

### Quem fala com quem

- **Leituras e escritas simples do app** (listar turmas, cadastrar aluno) podem ir direto ao Supabase com o token do usuário. O RLS garante o isolamento.
- **Tudo que envolve dinheiro, terceiros ou regra complexa** passa pela API: criar cobrança, autorizar Pix Automático, importar planilha, enviar notificação, receber webhook.
- A API recebe o token do usuário e cria o cliente Supabase **com esse token**, para o RLS valer também nela.
- A **service role** só existe em `apps/api/src/system/` (webhooks, jobs e a rota da página do responsável). Todo uso dela filtra `school_id` explicitamente e tem teste; na página do responsável, ela só chama funções que recebem o token do link (ver "Página do responsável").

### Login e sessão

- **Supabase Auth com e-mail e senha.** Recuperação de senha e confirmação de e-mail por **código de 6 dígitos** digitado no app (`verifyOtp`), sem link: funciona igual no Expo Go, no app instalado e na web. Os modelos de e-mail do painel mostram `{{ .Token }}`.
- **Regra da senha** igual à do painel (Authentication › Email): pelo menos 8 caracteres, com letras e números. Fica em `passwordSchema` (`packages/shared`); o erro `weak_password` do Supabase mostra a mesma mensagem.
- **"Require current password when updating" fica desligado** no painel. Com ele ligado, o "Esqueci a senha" não funciona: depois do código, o app salva a senha nova com `updateUser` sem saber a senha antiga.
- **E-mail:** no dev, os e-mails do Auth saem por SMTP próprio no Resend, com o remetente de teste (só entrega no e-mail do dono da conta do Resend).
- **Sessão no celular criptografada** (padrão "LargeSecureStore" do Supabase): a sessão vai cifrada com AES no AsyncStorage e a chave fica no `expo-secure-store`. Cada gravação usa uma chave nova. Na web, `localStorage` do navegador. Código em `apps/app/src/lib/`.
- **Variáveis do app:** o `apps/app/app.config.ts` lê o `.env` da raiz e passa ao app **só** as `EXPO_PUBLIC_` (teste garante que a `SUPABASE_SECRET_KEY` nunca vai).
- **Para onde o app leva:** `/` decide (`src/app/index.tsx`): sem sessão → `/entrar`; logado sem escola → `/onboarding`; com escola → `/inicio`. Os grupos de telas ficam atrás de `Stack.Protected`.
- **Checagem da escola sem internet:** se não der para conferir se o usuário tem escola, o app mostra "Sem conexão. Tente de novo" (com "Tentar de novo") e não monta nem o onboarding nem o início. Erro nunca vira "sem escola": um dono com escola poderia criar outra. Antes de chamar `create_school`, o onboarding confere de novo.
- **API:** rotas protegidas passam pelo `requireUser` (`apps/api/src/auth/`), que valida o token com `getClaims` e cria o cliente Supabase com o token do usuário. Sem token válido: 401.

## Modelo de dados (Fase 1)

Toda tabela tem `id uuid primary key default gen_random_uuid()`, `created_at timestamptz default now()` e, quando é dado de escola, `school_id uuid not null references schools`.

### Escola e acesso

| Tabela | Colunas principais | Observações |
| --- | --- | --- |
| `schools` | `name`, `document` (CPF ou CNPJ, só dígitos, opcional no início), `document_type` (`cpf`/`cnpj`), `phone`, `city`, `state`, `timezone` (padrão `America/Sao_Paulo`), `brand_color` (hex, opcional), `logo_path` (Storage, opcional), `payment_account_id` (conta no provedor, nulo até ativar) | Criada no passo 1 do onboarding, por `create_school`. Na Fase 1, cada usuário é owner de no máximo uma escola: a função recusa a segunda (erro com `hint` `already_owner`), com trava por usuário contra chamadas simultâneas. Revisar quando entrarem as várias unidades (fase 3) |
| `school_members` | `school_id`, `user_id` (auth.users), `role` (`owner`/`admin`/`coach`), `full_name` (nome e sobrenome; nulo em membro antigo), `nickname` (apelido, opcional) | Base de todas as políticas RLS. Único por (`school_id`, `user_id`). Nome e apelido só se gravam por função: `create_school` (nome do dono), `accept_school_invite` (nome de quem aceita) e `set_member_name` (o próprio membro ou o dono). Sem grant de update nessas colunas; o update direto continua só em `role`. Mesmas regras de texto em `packages/shared` (`memberNameSchema`) e no banco (`member_names`) |

### Turmas, alunos e responsáveis

| Tabela | Colunas principais | Observações |
| --- | --- | --- |
| `class_groups` | `name`, `weekdays smallint[]` (0 = domingo), `start_time`, `end_time` (`time`, no relógio da escola), `category` (texto livre, opcional), `capacity` (opcional, 1 a 999), `active` | Categoria nunca é obrigatória. Turma não se apaga pelo app, se arquiva (`active = false`): matrículas e chamadas apontam para ela. Dias válidos (`is_valid_weekdays`): 1 a 7, sem repetir. Fim sempre depois do início. Na tela, a semana começa na segunda |
| `guardians` | `name`, `phone` (E.164, **obrigatório**), `email` (opcional), `document` (CPF, opcional), `user_id` (nulo até ter login; o app nunca grava) | Um responsável pode ter vários alunos. **Telefone único por escola** (`unique (school_id, phone)`): mesmo telefone = mesmo responsável (irmãos), e dois cadastros simultâneos não duplicam. **Só owner e admin leem** (telefone, CPF, e-mail); o coach recebe o responsável embutido como `null` |
| `students` | `name`, `birth_date` (opcional), `guardian_id`, `document` (opcional), `active`, `notes` (sem campo na tela) | Não se apaga: inativa (`active = false`). Dados médicos ficam para a Fase 2, em tabela separada com acesso restrito |
| `enrollments` | `school_id`, `student_id`, `class_group_id`, `start_date` (o banco põe hoje), `end_date` (nulo = aberta) | Histórico de turmas do aluno. Um aluno pode ter várias matrículas abertas, nunca duas na mesma turma. **Matrícula aberta só para aluno ativo em turma ativa**, garantido por gatilho em qualquer caminho de escrita: inativar o aluno ou arquivar a turma encerra as matrículas abertas; matrícula encerrada não reabre nem muda de data; encerrar grava sempre hoje no fuso da escola |

**Mesma escola por FK composta:** `students (guardian_id, school_id)`, `enrollments (student_id, school_id)` e `enrollments (class_group_id, school_id)` apontam para `(id, school_id)`. O check de FK não passa pelo RLS: sem isso, um usuário poderia ligar um aluno seu a um responsável ou turma de outra escola sabendo só o uuid.

**Funções do app (todas `security invoker`, o RLS do usuário vale dentro delas):** `create_student` (responsável reaproveitado pelo telefone sem mudar os dados dele, aluno e primeira matrícula juntos; sem turma, o aluno nasce sem matrícula, caso usado só pela importação: o formulário exige turma), `update_student` (aluno e responsável; telefone de outro responsável vira `hint guardian_phone_taken`), `enroll_student`, `change_student_class_group`, `remove_student_from_class_group` e `archive_class_group`. Reativar aluno e reativar turma são `update` de `active`; inativar aluno é pela `deactivate_student` (tarefa 10, ver "Financeiro" abaixo). Erros de regra vêm com `hint` fixo (`student_inactive`, `class_group_archived`, `already_enrolled`, `not_enrolled`, `enrollment_closed`, `student_not_found`, `class_group_not_found`) e nenhuma mensagem leva o valor digitado; o app traduz só por `code` e `hint` (`studentErrorMessage`).

**Importação de alunos (tarefa 8):** o arquivo (.xlsx, CSV ou lista colada) é lido **no aparelho**, pelo parser em `packages/shared/src/import` (fflate + `@xmldom/xmldom` para o .xlsx, com limite de 5 MB por arquivo e de tamanho descompactado conferido durante a descompactação; CSV em UTF-8 ou Windows-1252 por tabela própria). Só as linhas já validadas vão para `POST /imports/students` na API, que valida de novo com o mesmo schema e chama `import_students` com o token do usuário. A função grava cada linha num ponto de salvamento próprio chamando o `create_student` (as regras de responsável e matrícula ficam num lugar só), marca como já cadastrado o aluno com o mesmo nome (`normalize_person_name`: sem acento, maiúsculas e espaços repetidos, o mesmo critério do `normalizeForSearch`) e o mesmo telefone de responsável, e grava o registro em `imports`. Uma importação por vez por escola (`pg_advisory_xact_lock`); limite de 500 linhas. Erro de linha vira só um código, tirado do `hint` ou do SQLSTATE.

**API e navegador:** o app na web chama a API de outra origem; o CORS só responde às origens de `API_CORS_ORIGINS` (lista no `.env`, nunca `*`). A API escuta em `API_HOST` (padrão `127.0.0.1`; `0.0.0.0` só para testar no celular em desenvolvimento). O log da API nunca leva o corpo da requisição nem `message`/`details` do banco: só código e status, também no error handler.

### Mensalidades e cobranças

| Tabela | Colunas principais | Observações |
| --- | --- | --- |
| `tuition_plans` | `student_id`, `start_month` (date, dia 1), `amount_cents` (R$ 1,00 a R$ 10.000,00), `due_day` (1 a 31), `discount_percent` (0 a 100), `discount_reason` (`sibling`, `scholarship`, `other`; obrigatório só com desconto), `created_by` | **Versões**: uma linha por aluno e mês de início, única por (`student_id`, `start_month`). Vale no mês M a versão de maior `start_month <= M`; não há coluna `active`. Em mês mais curto que o `due_day`, vence no último dia (31 vira 30, ou 28/29 em fevereiro). Versão que já gerou cobrança não muda nem se apaga |
| `invoices` | `student_id`, `guardian_id`, `tuition_plan_id`, `reference_month` (date, dia 1), `amount_cents` (já com desconto), `due_date` (dentro do mês de referência), `status`, `method`, `provider`, `provider_charge_id`, `pix_copy_paste`, `pix_expires_at`, `paid_at`, `paid_amount_cents`, `closed_by`, `cancelled_at`, `reopened_at`, `reopened_by` | Única por (`student_id`, `reference_month`): é a trava da geração, qualquer que seja o caminho. Nascem sem provedor e ganham o Pix logo depois, no job (tarefa 11). Não se apaga. `closed_by` (quem deu baixa por fora ou cancelou) e `cancelled_at` (tarefa 10) só nessas situações; `reopened_at`/`reopened_by` guardam o último "desfazer pagamento por fora". O Pix (`provider`, `provider_charge_id`, `pix_copy_paste`, `pix_expires_at`) é gravado uma vez só, com a cobrança em aberto (`invoice_charge_immutable`); o QR Code é a imagem do próprio copia e cola, então não se guarda imagem. Única por (`provider`, `provider_charge_id`). Checks: cancelada ⇔ `cancelled_at`; `paid_manual` ⇔ `method = 'manual'`; `paid` só com `method` Pix, cobrança no provedor e `paid_amount_cents = amount_cents`. Todo check confere com `is not null` a coluna que pode estar vazia (um check que dá NULL passa). Ver estados abaixo |
| `recurring_authorizations` | `guardian_id`, `provider`, `provider_authorization_id`, `status` (`pending`/`active`/`cancelled`/`rejected`), `max_amount_cents` | Uma autorização de Pix Automático por responsável e escola |
| `payment_events` | `provider`, `provider_event_id`, `type`, `provider_charge_id`, `amount_cents` (o que o provedor diz ter recebido), `occurred_at`, `body_sha256`, `school_id` e `invoice_id` (nulos se a cobrança não foi achada), `outcome`, `processed_at` | Registro dos webhooks (tarefa 11). **Único por (`provider`, `provider_event_id`)**: é a trava da idempotência. **Não guarda o corpo do provedor** (um Pix de verdade traz nome e CPF de quem pagou), só os campos que a baixa usa e o sha256 do corpo. `outcome`: `paid`, `already_paid`, `invoice_closed`, `amount_mismatch`, `invoice_not_found`, `ignored`. RLS ligado sem política: o app não lê nem escreve; a service role só lê, e a escrita é só pelo `record_payment_event`. Ninguém apaga (os eventos sem escola ficam no dev depois dos testes, só com ids fictícios) |

**Estados de uma cobrança (`invoices.status`):**

```
pending ──(pagamento confirmado)──▶ paid
   │
   ├──(passou do vencimento)──▶ overdue ──(pagamento)──▶ paid
   │
   ├──(dono marca pago por fora)──▶ paid_manual ──(dono desfaz)──▶ pending ou overdue
   │
   └──(dono cancela)──▶ cancelled
```

`method`: `pix_automatic`, `pix`, `manual`. Valores sempre em centavos. Pago por fora e cancelar valem para `pending` e `overdue`. Desfazer só existe para `paid_manual` (nunca para a paga pelo provedor) e volta para `overdue` se o vencimento já passou no fuso da escola, senão para `pending`.

**Mensalidades (tarefa 9):** as regras são puras, em `packages/shared/src/tuition.ts`: `dueDateFor` (dia 1 a 31 ajustado ao mês curto), `invoiceDueDate` (a cobrança que nasce depois do vencimento do mês, de aluno que entrou no meio do mês, vence no próprio dia: nunca nasce atrasada), `discountedAmountCents` (`floor((valor × (100 − %) + 50) / 100)`, centavo meio para cima, só inteiros), `planForMonth`, `tuitionStartRule` e `planMonthlyInvoices` (uma cobrança por aluno ativo, com responsável e com versão que vale no mês, sem cobrança do mês ainda; bolsa integral, 100%, fica de fora). O aluno que entra no meio do mês paga o valor cheio; valor proporcional fica para a fase 2.

- **Mudança de valor:** se a versão que vale neste mês já foi cobrada (começou antes deste mês ou já tem a cobrança deste mês), a mudança vira versão nova no mês seguinte, sem escolha. Se não, o dono escolhe "este mês" ou "o próximo", e as versões que ainda não valeram dão lugar à escolhida. A mesma regra está em `tuitionStartRule` (app) e em `apply_tuition_plan` (banco).
- **Quem lê e escreve:** só owner e admin leem `tuition_plans` e `invoices` (RLS); o coach nem consulta. Ninguém escreve direto: mensalidade só pelas funções `security definer` `set_tuition_plan` (um aluno), `set_class_group_tuition` (alunos ativos com matrícula aberta na turma, cada um mantém o desconto que já tinha, tudo ou nada) e `import_tuition_plans` (valores da planilha, parser da tarefa 8, casando pelo nome com `normalize_person_name` e pelo telefone do responsável; mantém dia e desconto de quem já tem mensalidade; cada linha num ponto de salvamento próprio; registro em `imports` com `kind = 'tuition'`). As três passam por `tuition_student_for_edit` (quem não é da escola recebe "não encontrado"; o coach, 42501) e `apply_tuition_plan`. A API chama as três com o token do usuário: `PUT /students/:id/tuition-plan`, `PUT /class-groups/:id/tuition-plan` e `POST /imports/tuition` (telefone normalizado para E.164 antes). Cobrança só pela service role, nos jobs.
- **Gatilhos:** `invoices_check_insert` confere a cobrança nova (aluno ativo, responsável atual do aluno, a versão do mês do próprio aluno, valor igual à fórmula do desconto, nasce `pending`); trava o aluno com `for share`, então uma inativação ou mudança de mensalidade em andamento termina antes. `invoices_guard_update`: depois de criada, aluno, responsável, versão, mês, valor e vencimento não mudam; o status só anda pelo desenho acima; paga ou cancelada não muda mais, com uma exceção (tarefa 10): `paid_manual` volta para `pending`/`overdue` só quando a mesma atualização grava um `reopened_at` novo, limpa `method`, `closed_by`, `paid_at` e `paid_amount_cents` e põe a situação certa para o vencimento; `reopened_*` só mudam assim. `tuition_plans_guard_update`: versão já cobrada não muda, e nenhuma muda de aluno. A fórmula do desconto está nos dois lados (gatilho e `shared`) e os dois são testados com os mesmos casos (`packages/shared/test/fixtures/discountCases.ts`). Erros com `hint` fixo (`student_inactive`, `invoice_guardian_mismatch`, `invoice_plan_mismatch`, `invoice_invalid`, `invoice_closed`, `invoice_immutable`, `invoice_status_transition`, `tuition_plan_billed`, `tuition_plan_immutable`).
- **Financeiro (tarefa 10):**
  - **Leitura:** `finance_invoices(escola, mês)` (`security invoker`, só owner e admin) devolve um jsonb só, com `today` no fuso da escola e as cobranças do mês mais as em aberto vencidas de qualquer mês, já com nome do aluno, responsável, telefone e turmas abertas. Cada tabela é lida uma vez, numa CTE `materialized`. Enquanto o `mark-overdue` não está agendado, a pendente com vencimento antes de hoje aparece como atrasada (`effectiveStatus` em `shared`); o banco não muda por isso. Os números do painel saem de `summarizeMonth` (esperado = não canceladas; recebido = `paid` + `paid_manual`; pendente; atrasado), testados contra a soma das cobranças.
  - **Escrita:** o usuário continua sem escrita direta em `invoices`. `mark_invoice_paid_manual(id, data)` (valor cheio, sem taxa; data de até 60 dias atrás até hoje, padrão hoje; hoje grava o momento, outro dia grava meio-dia no fuso da escola), `undo_manual_payment(id)` e `cancel_invoice(id)` são `security definer` e passam por `invoice_for_edit` (sem `execute` para o app): quem não é da escola recebe "não encontrada" (`invoice_not_found`), o coach recebe 42501, e a linha só é travada depois de conferir o acesso. Hints: `invoice_closed`, `invoice_not_manual`, `invoice_paid_on_future`, `invoice_paid_on_too_old`, `finance_month_invalid`. O app traduz por `financeErrorMessage`.
  - **Inativar aluno com cobrança em aberto:** a ficha do aluno lista as pendentes e atrasadas dele e o dono escolhe "Inativar e cancelar as cobranças" ou "Inativar e manter". As duas vão pela `deactivate_student(aluno, cancelar)` (`security definer`, owner e admin): trava o aluno, inativa (o gatilho encerra as matrículas) e, se pedido, cancela as em aberto, na mesma transação; devolve `{cancelled: n}`. A trava faz a geração de cobrança do aluno esperar e depois recusar (`student_inactive`).
  - **Exportação:** `school_export(escola)` (`security invoker`, owner e admin) devolve alunos, responsáveis, turmas, matrículas abertas e cobranças numa lista explícita de colunas: nunca CPF (`document`), observações (`notes`), `closed_by` nem `reopened_*`. A mensalidade do aluno é a versão que vale no mês atual. O app monta um .xlsx de 4 abas (Alunos, Responsáveis, Turmas, Cobranças) em `packages/shared/src/export` com o `fflate` (sem biblioteca nova): texto em `inlineStr` (nunca vira fórmula), dinheiro em célula numérica com formato `R$ #.##0,00` escrita a partir dos centavos por conta inteira (`centsToDecimalString`, sem float), datas em célula de data `dd/mm/aaaa`. Na web baixa direto; no celular, cache do app e compartilhar (`apps/app/src/finance/downloadExport.ts`).
  - **Telas e acesso:** `/financeiro` (painel do mês, filtros de situação e turma, "Exportar dados") e `/financeiro/[id]` (detalhe com pago por fora, desfazer e cancelar, cada um com confirmação), as duas com `RequirePermission viewFinance`: o coach que abre o link vê o aviso e nada é lido. No celular, o Financeiro entra na barra de baixo e a Equipe vai para o fim do Início (só o dono). Os cartões do Início usam `finance_invoices` do mês quando o modo demonstração está desligado. Código em `apps/app/src/finance/`.
- **Telas:** cartão "Mensalidade" na ficha do aluno (valor com desconto, vencimento e a versão do mês que vem, só owner e admin), mensalidade do aluno, mensalidade da turma (com confirmação) e importar mensalidades. Código em `apps/app/src/tuition/`.

### Presença e comunicação

| Tabela | Colunas principais | Observações |
| --- | --- | --- |
| `sessions` | `school_id`, `class_group_id`, `date`, `cancelled` (bool), `cancel_reason` (obrigatório no cancelado, até 200) | Um treino de uma turma num dia, único por (`class_group_id`, `date`). Criado na hora em que alguém abre a chamada, salva ou cancela o treino (sem job na Fase 1); a agenda sai dos `weekdays` da turma. Gatilho: turma ativa, dia de treino dela, de 7 dias atrás a 30 dias à frente no fuso da escola; não cancelado só até hoje; **com chamada não cancela**. Base da sequência de presença e dos "sumidos dos treinos" (tarefa 23) |
| `attendance` | `school_id`, `session_id`, `student_id`, `status` (`present`/`absent`/`excused`), `marked_by`, `marked_at` | Único por (`session_id`, `student_id`): salvar de novo substitui, vale o último que chega. Gatilho: treino não cancelado, de 7 dias atrás até hoje, aluno matriculado na turma naquele dia (`enrollment_covers`: `start_date <= dia` e `end_date` nula ou maior; sem filtro de aluno ativo, porque inativar já encerra as matrículas hoje); `marked_by` e `marked_at` sempre de quem salvou |
| `announcements` | `title` (até 80, uma linha), `body` (até 1500, com quebra de linha), `class_group_ids uuid[]` (vazio = escola toda), `request_id`, `send_at`, `status` (`scheduled`/`sent`/`cancelled`), `sent_at`, `cancelled_at`, `cancelled_by`, `created_by` | Tarefa 16. Dono e admin leem todos; o treinador, só os enviados (texto, turmas, datas). Ninguém do app escreve direto: só pelas funções (ver "Notificações"). Único por (`school_id`, `request_id`): toque duplo não cria dois. O texto fica só aqui, nunca no `notification_log` |
| `notification_log` | `school_id`, `invoice_id` ou `announcement_id` (um dos dois, conforme o `kind`), `guardian_id`, `kind` (`invoice_created`, `reminder_before`, `due_today`, `overdue_1`, `overdue_7`, `overdue_15`, `paid`, `announcement`), `channel` (`whatsapp`/`email`), `status` (`queued`/`sent`/`failed`), `created_at`, `updated_at` | Tarefa 14, ampliada na 16. **Únicos por (`invoice_id`, `kind`, `channel`) e por (`announcement_id`, `guardian_id`, `channel`)**: as travas de "um lembrete sai uma vez só" e de "um comunicado chega uma vez a cada responsável". Não guarda o texto montado, o telefone nem o e-mail. Só dono e admin leem; escrita só pelas funções (`claim_notifications`/`finish_notification`, service role; `claim_announcement`/`finish_announcement_delivery`, dono, admin ou service role). O painel "quem não recebeu" do Financeiro lê só as linhas de cobrança |

**Chamada (tarefa 15):** FKs compostas `(id, school_id)` ligam treino, turma e aluno da mesma escola. Todo membro (owner, admin e coach) lê, faz chamada e cancela treino; ninguém apaga. Funções `security invoker`: `open_session`, `attendance_roster` (só id, nome e status salvo, também para o coach), `save_attendance` (até 200 alunos, cada um num ponto de salvamento próprio; devolve o resultado por aluno), `cancel_session` e `uncancel_session`. Erros com `hint` fixo (`not_training_day`, `session_too_old`, `session_too_far`, `session_in_future`, `session_cancelled`, `session_has_attendance`, `session_not_cancelled`, `student_not_enrolled`, `attendance_invalid`, `cancel_reason_invalid`), traduzidos por `attendanceErrorMessage`.

**Chamada sem internet:** "hoje" no app é sempre no fuso da escola (`schools.timezone`, `schoolToday`), como no banco. Ao abrir a chamada de hoje, o app guarda no aparelho só as turmas (nome, dias, horário) e a lista da turma (id e nome do aluno) com o último status conhecido do servidor por aluno (da abertura com internet ou do último envio que chegou). Sem internet, a tela abre com esses status e, por cima, o que está na fila; nunca "todos presentes" quando já se sabe o que foi salvo. Sem os status do servidor daquele dia, avisa que salvar substitui uma chamada que talvez já exista. Salvar sempre passa por uma fila no aparelho (só turma, dia, ids e status), que envia em ordem, uma por vez; tenta ao abrir o app, ao voltar para a frente, quando a tela de chamada abre e a cada 30 s com pendência. Sai da fila só o que chegou ao banco ou foi recusado por regra (`isRuleRefusal`: hint conhecido, ou 42501 com 403); rede, 5xx, tempo esgotado e sessão expirada (401) ficam. Recusa vira aviso na tela de chamada com turma, dia e nomes até a pessoa fechar. No celular, tudo cifrado com o `LargeSecureStore` (acesso serializado: gravar é chave e depois texto cifrado); na web, AsyncStorage. Sair da conta apaga tudo (`clearAttendanceStorage`). Código em `apps/app/src/attendance/`.

**Sequência de presença e sumidos (tarefa 23):** as regras são puras, em `packages/shared/src/attendanceStreak.ts` (`attendanceStreak`, `missingStudents`, `missingMessage`, `whatsAppLink`). A sequência é da criança e atravessa as turmas (ordem: dia, horário de início da turma, id da turma); presença soma, falta comum zera, justificada não soma nem quebra; treino sem chamada ou cancelado não tem registro. Sumido: aluno ativo que faltou (falta comum) às 2 últimas chamadas feitas de pelo menos uma turma aberta e não veio nem justificou nas das outras. Leitura por duas funções `security invoker` que devolvem um jsonb só (uma leitura direta seria cortada em `max_rows` = 1000) e só ids, datas, horário e status, então o coach também lê: `attendance_history(escola, ids?, before?)` (chamada e início; por aluno, as presenças desde o mais antigo entre a última falta comum e o último registro que não é falta, e as 2 últimas chamadas de cada turma aberta com o status dele) e `student_attendance_history(aluno)` (histórico inteiro, para a maior sequência). "Mandar mensagem" abre o WhatsApp do próprio dono pelo link `wa.me` (sem provedor); só owner e admin veem o botão e leem o telefone do responsável.

### Página do responsável (tarefa 17)

| Tabela | Colunas principais | Observações |
| --- | --- | --- |
| `guardian_links` | `school_id`, `guardian_id` (FK composta com a escola, `on delete cascade`), `token_hash` (sha256, único), `expires_at` | O link pessoal do responsável. **Um token por mensagem**, 32 bytes aleatórios em base64url (43 caracteres), que só existe no link; o banco guarda o sha256. Vale 30 dias. Ninguém do app lê a tabela (RLS sem política, sem grant para `authenticated`). No máximo 50 valendo por responsável (o mais antigo sai) e os vencidos dele são apagados a cada emissão |

- **Emitir:** `issue_guardian_link(responsável)` (security definer) devolve o token uma vez. Quem chama: a service role (jobs e webhook) ou o dono/admin da escola (rota `POST /guardians/:id/page-link`, com o token do usuário); o treinador recebe 42501; responsável de outra escola ou inexistente, o mesmo "não encontrado" (`guardian_not_found`).
- **Desativar:** `revoke_guardian_links(responsável)` (dono e admin, `POST /guardians/:id/page-link/revoke`) apaga todos os links do responsável. Trocar o telefone do responsável apaga os links também (gatilho `guardians_revoke_links_on_phone_change`): eles foram para o número antigo.
- **Ler:** `guardian_page_access(token)` (security invoker, **só a service role executa**) devolve a escola (nome, cor, fuso), o primeiro nome do responsável e o primeiro nome de cada filho ativo (o nome completo não sai do banco; nada de CPF, nascimento, observações, telefone ou e-mail), ou `null` quando o link não vale (errado, vencido, desativado, fora do formato: os casos não se distinguem). Quem chama é a rota `POST /guardian-page` da API (`apps/api/src/system/guardianPage/`), sem login. Não se dá `execute` ao `anon`: a chave publishable é pública, e a função ficaria fora do limite de tentativas da API.
- **O token nunca vai para log, erro ou outro site:** o link é `{GUARDIAN_PAGE_URL}#<token>`; o fragmento não vai ao servidor do site, ao `Referer` nem à prévia do WhatsApp. A página manda o token no corpo do POST (o log de requisições do Fastify registra a URL); a resposta leva `Cache-Control: no-store` e `Referrer-Policy: no-referrer`; o site tem `<meta name="referrer" content="no-referrer">`; a página não carrega imagem nem script de outro site. O log da API leva só o resultado (`ok`, `invalid`, `limited`, `error`), e o log de requisições da API inteira só método e caminho (sem IP).
- **Respostas:** 200 com os dados; 404 `{ error: 'link_invalid' }` para todo link que não vale, com o mesmo corpo; 429 `{ error: 'too_many_attempts' }`.
- **Limite de tentativas** (em memória na API, por IP, janela de 15 minutos; decisão do Lucas): depois de 30 tokens inválidos, os inválidos seguintes recebem 429 até a janela acabar, mas **token válido nunca é barrado por essa conta** (muitos pais saem pela mesma operadora, e quem tem o link certo já tem acesso). O limite geral, de 600 pedidos por IP, conta todos e protege o banco. O IP não vai para o log.
- **Página:** `/responsavel` no app web (Expo), fora dos guardas, sem login, sem a abertura do FUTFuture e sem o cliente do Supabase; cabeçalho na cor da escola (`SchoolThemeProvider`). Link que não vale: "Este link não está mais valendo. Abra a mensagem mais recente da escola ou peça um link novo para ela.", sem nada da escola. Código em `apps/app/src/guardianPage/`.
- **Cobranças (bloco 2):** `guardian_page_invoices(token)` (security invoker, só a service role) devolve `today` no fuso da escola, as em aberto (pendentes e atrasadas de qualquer mês, com o Pix copia e cola e a validade dele) e os últimos 12 pagamentos (`paid` e `paid_manual`, os dois como "Pago" para o pai), só com o primeiro nome do aluno e sem método, provedor, `closed_by` ou datas internas; canceladas não aparecem. Índice `invoices_guardian_id_idx`. A rota junta as duas leituras; se uma disser que o link não vale, a página não vale. Na página: "Copiar código Pix" (principal só na primeira cobrança), o código para copiar à mão quando o navegador não deixa, o QR Code (`qrcode-generator` 2.0.4, desenhado com o `react-native-svg`; visível na web larga, atrás de "Mostrar QR Code" no celular), "Pix não pronto" sem Pix ou com ele vencido e "Já pagou? Atualizar".
- **Link nas mensagens:** o `send-reminders` usa o `createPaymentLinkFor` (`apps/api/src/notifications/paymentLink.ts`) com a service role: um link novo por mensagem; se a emissão falhar, a mensagem sai na versão sem link e o log leva só ids e o código. O aviso de pago continua sem link. "Cobrar pelo WhatsApp" (Início) e "Mandar pelo WhatsApp" (Quem não recebeu) criam o link pela API antes de abrir o `wa.me`; erro na emissão mostra a frase e não abre o WhatsApp.
- **Presença e comunicados (bloco 3):** `guardian_page_attendance(token)` devolve, por filho ativo, as chamadas feitas no mês atual (no fuso da escola, do dia 1 até hoje): data, nome da turma e situação; treino sem chamada ou cancelado não aparece. `guardian_page_announcements(token)` devolve os 20 comunicados enviados mais recentes em que o responsável tem linha no `notification_log` (os destinatários calculados na hora do envio, com qualquer resultado), com título, texto, data de envio e as turmas escolhidas (vazio = escola toda). As duas: security invoker, só a service role. A rota junta as quatro leituras. Na página: Mensalidades em aberto, Presença em {mês} (um cartão por filho, com o resumo "8 presenças em 10 treinos, 1 falta justificada" e o selo de cada chamada), Comunicados e Pagamentos; o cartão "Alunos" do bloco 1 saiu.
- **Link no aviso do comunicado:** `createAnnouncementLinkFor` (`apps/api/src/announcements/announcementLink.ts`), um link novo por aviso: na rota, com o cliente de quem envia (dono ou admin); no job `send-announcements`, com a service role. Se falhar (ou se a API estiver sem `GUARDIAN_PAGE_URL`, o que só acontece nos testes da rota), o aviso sai na versão sem link. O "Mandar pelo WhatsApp" do detalhe do comunicado continua mandando o texto inteiro, sem link.
- **Consentimento (bloco 5):** a página só mostra cobranças, presença e comunicados depois do aceite dos termos de uso e da política de privacidade na versão atual (`guardian_terms_version`, a mesma do shared, `GUARDIAN_TERMS_VERSION`; texto novo = versão nova = migração nova). A regra é do banco: `guardian_link_resolve` passa a exigir o aceite, então as três leituras devolvem `null` antes; o cabeçalho (`guardian_page_access`, sem os filhos antes do aceite, com o estado do consentimento) e a gravação (`guardian_page_consent`) usam `guardian_link_resolve_open`. A rota `POST /guardian-page/consent` (mesmo limite de tentativas; 409 `terms_version_outdated`) grava o aceite e, separado e opcional, o WhatsApp; depois do aceite, a página tem "Receber pelo WhatsApp" e "Parar de receber" (com confirmação). Textos em rascunho para revisão de advogado (`packages/shared/src/guardianTerms.ts`), com o selo "Texto provisório" na página. A ficha do aluno mostra quando o responsável aceitou e se autorizou o WhatsApp.
- **Cor e escudo (bloco 4):** a tela `/configuracoes` (só o owner, permissão `editSchool`; no menu lateral e, no celular, no fim do Início) escolhe a cor da escola (cores prontas em `shared`, `SCHOOL_COLOR_PRESETS`, ou o código `#RRGGBB`; o azul padrão grava `null`) com a prévia do topo e do botão da página dos pais, e envia o escudo (PNG, JPEG ou WebP até 1 MB, pelo `expo-document-picker`; tipo e tamanho conferidos no aparelho e de novo no Storage). O escudo fica no bucket privado `school-logos`, em `<escola>/<uuid>.<png|jpg|webp>` (`school_logo_school_id` tira a escola do caminho): membros da escola leem, só o owner grava, troca e apaga (RLS em `storage.objects`); `schools.logo_path` só aponta para a pasta da própria escola (check `schools_logo_path_own_folder`). Cada envio grava um arquivo novo, troca o `logo_path` e só então apaga o antigo. A `guardian_page_access` devolve o caminho; a rota da página troca por um endereço assinado de 10 minutos (o caminho não vai para a página) e, se falhar, a página abre com as iniciais. Cor clara (contraste menor que 3:1 com `surface-raised`, `needsSchoolOutline`): o `SchoolThemeProvider` liga `schoolOutline` e o botão principal e o topo da página ganham borda em `border-strong`. Rodapé "feito com FUTFuture" no fim da página.
- **Dono:** cartão "Página do responsável" na ficha do aluno (dono e admin): "Enviar link da página" cria um link e abre o `wa.me` do dono para o responsável com o texto aprovado (`guardianLinkMessage`, em `shared`); "Desativar links da página", com confirmação.

### LGPD e importação

| Tabela | Colunas principais | Observações |
| --- | --- | --- |
| `consents` | `school_id`, `guardian_id` (FK composta, `on delete cascade`), `kind` (`terms_privacy` ou `whatsapp_messages`), `version`, `granted`, `source` (`guardian_page`), `created_at` | Tarefa 17. Histórico: uma linha por decisão, nunca alterada nem apagada pelo app. Termos: só o aceite. WhatsApp: autorizou (`true`) ou parou (`false`); vale a última. Sem IP nem navegador (dados mínimos; a data e a versão bastam). Dono e admin leem; ninguém do app escreve (só `guardian_page_consent`, pela rota da página) |
| `imports` | `kind` (`students` ou `tuition`, tarefa 9), `source` (`csv`/`xlsx`/`paste`), `rows_total`, `rows_ok`, `rows_skipped` (já cadastrados), `rows_error`, `errors jsonb`, `created_by` | Registro de cada importação. Não guarda o arquivo original. `errors` é só `[{line, code}]`: um check (`is_import_errors`) recusa qualquer outra chave, então nome, telefone ou CPF não entram. Só owner e admin leem; ninguém altera nem apaga |

## Isolamento por escola (RLS)

Toda tabela com `school_id` tem RLS ligado e políticas baseadas em `school_members`:

```sql
-- função auxiliar
create function is_member(sid uuid, roles text[] default array['owner','admin','coach'])
returns boolean language sql stable security definer set search_path = public as $$
  select exists (
    select 1 from school_members m
    where m.school_id = sid and m.user_id = auth.uid() and m.role = any(roles)
  );
$$;

-- exemplo de política
alter table students enable row level security;
create policy students_select on students for select using (is_member(school_id));
create policy students_write  on students for all
  using (is_member(school_id, array['owner','admin']))
  with check (is_member(school_id, array['owner','admin']));
```

**Configuração do projeto Supabase:** "Automatically expose new tables" está **desligado** e "Enable automatic RLS" está **ligado**. Por isso:

- Toda tabela nasce com RLS ligado e sem acesso nenhum. Mesmo assim, a migração escreve `enable row level security` explicitamente (fica documentado e vale em qualquer ambiente).
- Toda migração que cria tabela faz os `grant` necessários de forma explícita, só para os papéis que precisam: em geral `grant select, insert, update, delete on <tabela> to authenticated;`. Nunca `grant` para `anon`, salvo decisão registrada aqui (a página do responsável passa pela API, que chama `guardian_page_access` com a service role; o `anon` não tem nada).
- Funções chamadas pelo app (ex.: `create_school`) recebem `grant execute ... to authenticated` e `revoke execute ... from public, anon`.

Regras de papel na Fase 1:

| Ação | owner | admin | coach |
| --- | --- | --- | --- |
| Ver turmas e alunos | sim | sim | só das suas turmas (Fase 2; na Fase 1, todas) |
| Ver responsáveis (telefone, CPF, e-mail) | sim | sim | não |
| Cadastrar e editar alunos e turmas | sim | sim | não |
| Ver e mexer no financeiro | sim | sim | não |
| Fazer chamada | sim | sim | sim |
| Enviar comunicado | sim | sim | não; lê os enviados (tarefa 16). Escrever para as suas turmas: decidir na tarefa 33 |
| Gerenciar membros e dados de pagamento da escola | sim | não | não |

**Teste obrigatório para toda tabela:** criar duas escolas com usuários diferentes e provar que o usuário da escola A não lê, não insere, não altera e não apaga nada da escola B.

## Pagamentos

### Interface única, provedor trocável

```ts
// packages/shared ou apps/api/src/payments/provider.ts
interface PaymentProvider {
  createSchoolAccount(input: SchoolAccountInput): Promise<{ accountId: string }>;
  createPixCharge(input: PixChargeInput): Promise<{ chargeId: string; qrCode: string; copyPaste: string; expiresAt: Date }>;
  createRecurringAuthorization(input: RecurringAuthInput): Promise<{ authorizationId: string; qrCode: string; copyPaste: string }>;
  chargeRecurring(input: RecurringChargeInput): Promise<{ chargeId: string }>;
  cancelCharge(chargeId: string): Promise<void>;
  parseWebhook(headers: Record<string, string>, rawBody: string): PaymentWebhookEvent; // valida assinatura ou lança erro
}
```

- Primeira implementação: **`FakePaymentProvider`**, que simula tudo localmente e permite disparar webhooks de teste. Todo o fluxo é construído e testado com ele.
- Depois: implementação do provedor escolhido (Asaas, Efí ou Woovi) **em sandbox**.
- Cada escola recebe numa conta própria no provedor. Nossa taxa sai por split. **O FUTFuture nunca guarda saldo de escola.**

- **Na tarefa 11** a interface tem só o que o fluxo usa: `createPixCharge`, `cancelCharge` e `parseWebhook` (`apps/api/src/payments/provider.ts`). `createSchoolAccount` entra na tarefa 12 e as de Pix Automático na 13. A entrada do Pix não leva nome, telefone nem CPF: só o id da cobrança (que serve de chave de idempotência no provedor), a conta da escola, o valor e o vencimento.
- **Provedor fake** (`apps/api/src/payments/fakeProvider.ts`): o Pix é fictício (`FUTFUTURE-PIX-FICTICIO-<id>`, não paga em banco nenhum) e o mesmo para o mesmo id (`fake_<id da cobrança>`). O webhook é assinado com HMAC-SHA256 sobre `<timestamp>.<corpo>`, no cabeçalho `x-fake-signature: t=<s>,v1=<hex>`, com 5 minutos de tolerância e comparação em tempo constante. `PAYMENT_PROVIDER` só aceita `fake`, que nunca sobe em produção; o `PAYMENT_WEBHOOK_SECRET` precisa ter 32 caracteres ou mais.
- **Pix no job:** o `generate-monthly-invoices` cria o Pix das cobranças logo depois de inseri-las; o job `create-pix-charges` faz só esse passo e repete o que falhou (ver "Jobs agendados").
- **Simulador (só desenvolvimento):** `pnpm --filter @futfuture/api payment:simulate --invoice <id>` assina um `charge.paid` como o provedor fake e manda para o webhook local. `--amount` manda outro valor, `--event` repete um id de evento e `--repeat` manda o mesmo evento duas vezes.

### Webhook

`POST /webhooks/payments/:provider`, sem login, em `apps/api/src/system/webhooks/` (a service role só ali).

1. Validar a assinatura sobre o corpo cru, antes de ler o JSON (falhou → 401, nada é gravado). O corpo como texto vale só nesta rota; o limite é de 64 KB. Assinatura certa com corpo num formato desconhecido → 400, nada é gravado.
2. `record_payment_event` (`security definer`, só a service role tem `execute`), numa transação: insere o evento com `ON CONFLICT DO NOTHING` na trava (`provider`, `provider_event_id`). Evento repetido, mesmo chegando ao mesmo tempo, espera o primeiro terminar, não insere e devolve `duplicate`.
3. Trava a cobrança (`for update`) e dá baixa só em `pending`/`overdue` com o valor exato: `paid`, `method = 'pix'`, `paid_at` do evento (nunca no futuro). Valor diferente (`amount_mismatch`), cobrança paga por fora ou cancelada (`invoice_closed`), já paga pelo provedor (`already_paid`) ou não achada (`invoice_not_found`): a cobrança não muda e o caso fica no evento. Tipo que não é pagamento: `ignored`.
4. Responder 200 a todo evento gravado ou repetido; erro do banco → 500 (o provedor manda de novo).
5. Se deu baixa, avisa o responsável na hora (`notifyPaid`, tarefa 14), só das 08:00 às 21:00 no fuso da escola; fora disso, o próximo `send-reminders` manda. Falha no aviso só vai para o log; a resposta continua 200.

O log tem só ids, tipo, `outcome` e status: nunca o corpo, os cabeçalhos, nome, telefone ou CPF.

**Fica para a tarefa 12, antes do provedor real:** avisar o dono no Financeiro dos eventos `invoice_closed` e `amount_mismatch`, e cancelar o Pix no provedor ao cancelar a cobrança ou dar baixa por fora. Até lá, `cancelCharge` não é chamado (no fake não faz nada).

## Jobs agendados

| Job | Quando | O que faz |
| --- | --- | --- |
| `generate-monthly-invoices` | Diário, 03:00 (America/Sao_Paulo) | Cria as cobranças do mês (no fuso de cada escola, `schools.timezone`) com `planMonthlyInvoices`. Insere em lotes de 500 com `ON CONFLICT DO NOTHING` na unicidade (`student_id`, `reference_month`); lote recusado é repetido aluno por aluno, e o recusado vai para o log com `student_id` e o código. Idempotente: a segunda rodada não cria nada |
| `charge-recurring` | Diário | Para responsáveis com Pix Automático ativo, agenda o débito no provedor com a antecedência que ele exigir |
| `mark-overdue` | Diário, 00:30 | `pending` com vencimento antes de hoje (no fuso da escola) vira `overdue`; no dia do vencimento ainda não |
| `send-reminders` | Diário, 09:00 | Cobrança criada, 3 dias antes, no dia, 1, 7 e 15 dias depois e pagamento confirmado (tarefa 14; ver "Notificações") |
| `send-announcements` | A cada 5 minutos (tarefa 25) | Comunicados agendados (escritos fora do horário) que já podem sair, só das 08:00 às 21:00 no fuso da escola (tarefa 16; ver "Notificações") |
| `generate-sessions` | Não usado na Fase 1 | O treino nasce quando a chamada é aberta, salva ou cancelada (tarefa 15). Volta a ser útil se um lembrete de "chamada não feita" precisar dos treinos antes de acontecerem |

Na Fase 1, os jobs podem rodar com um agendador simples na API (ex.: `node-cron`) ou com Supabase Scheduled Functions. Todo job é idempotente e registra o que fez.

**Implementados na tarefa 9:** `generate-monthly-invoices` e `mark-overdue`, em `apps/api/src/system/jobs/` (a service role só ali, por `createAdminClient`; ver `apps/api/src/system/README.md`). Rodam por escola, e uma escola com erro não impede as outras. O log é uma linha JSON por registro, só com ids, datas, códigos e contagens. Por enquanto rodam à mão: `pnpm --filter @futfuture/api job <nome> --school <id>` (uma ou mais escolas) ou `--all` (todas; sem `--school` é obrigatório dizer `--all`). O agendamento fica para a tarefa 25.

**Tarefa 11:** `create-pix-charges` cria no provedor o Pix das cobranças `pending`/`overdue` que ainda não têm, até 500 por escola por rodada, e grava só se a cobrança continua em aberto e sem Pix. O erro de uma cobrança vai para o log com o id e o código (do provedor, só `provider_error`) e não para as outras. O `generate-monthly-invoices` roda esse passo nas mesmas escolas logo depois de inserir as cobranças.

## Notificações

Mesmo padrão dos pagamentos: interface `NotificationSender` (`apps/api/src/notifications/sender.ts`) com `FakeNotificationSender`, e depois o provedor real de WhatsApp (API oficial do WhatsApp Business, via provedor) e e-mail. `NOTIFICATION_SENDER` só aceita `fake`, que nunca sobe em produção; o fake não manda nada a ninguém e não imprime texto nem destino (`NOTIFICATION_FAKE_FAIL`, só dev, faz um canal falhar).

**Tarefa 14 (lembretes de cobrança):**

- **Regras puras** em `packages/shared/src/notifications.ts`, com "hoje" no fuso da escola (`schoolToday`): o lembrete do dia (`reminderKindFor`: criada até 4 dias antes do vencimento, "antes do vencimento" de 3 a 1 dia antes, no dia, 1 a 6, 7 a 14 e 15 a 21 dias depois; depois do 21º dia, nada). Sai só o tipo do dia, e só se ainda não saiu: um tipo que ficou para trás não sai atrasado. Só cobrança `pending`/`overdue` recebe lembrete; paga (`paid`, `paid_manual`) ou cancelada interrompe; baixa desfeita recebe o tipo do dia se ele ainda não saiu. Aviso de pago (`paidNoticeDue`) até 2 dias depois do pagamento, no fuso da escola; o webhook só manda na hora das 08:00 às 21:00 (`withinSendingHours`). Canais: WhatsApp sempre, e-mail quando o responsável tem.
- **Textos** (aprovados pelo Lucas): templates no estilo do WhatsApp (variáveis entre chaves, sem emoji, sem link encurtado, sem quebra de linha), cada um com e sem link, e o assunto do e-mail. O link vai sempre no fim. O de atraso sem link é o texto de cobrança aprovado na tarefa 10 (`overdueMessage`).
- **Trava no banco:** `claim_notifications(escola, itens)` (`security definer`, só service role) insere uma linha `queued` por item com `ON CONFLICT DO NOTHING` na trava (`invoice_id`, `kind`, `channel`); quem não inseriu não envia. Confere, com a cobrança travada (`for share`), que ela ainda pede aquele tipo e que o responsável tem e-mail; percorre os itens sempre na mesma ordem (duas reservas ao mesmo tempo não travam em ciclo). `finish_notification` grava `sent` ou `failed`, uma vez. Envio que falhou não é repetido sozinho (prefere-se não chegar a chegar duas vezes) e aparece no painel; envio que parou no meio fica `queued`.
- **Job `send-reminders`** (`apps/api/src/system/notifications/`): por escola, calcula em `shared` o que vale hoje, reserva (até 500 por rodada), monta o texto, manda e grava o resultado. `paymentLinkFor` (`apps/api/src/notifications/paymentLink.ts`) devolve `null` até a tarefa 17, e as mensagens saem na versão sem link. O log tem só ids, tipos, canais, códigos e contagens: nunca nome, telefone, e-mail, link ou texto.
- **Painel "quem não recebeu":** `notification_failures(escola)` (`security invoker`, dono e admin, um jsonb só) devolve os responsáveis cuja última rodada (uma cobrança e um tipo) não teve nenhum canal enviado: todos `failed`, ou `queued` há mais de 15 minutos. Lembrete de cobrança já paga ou cancelada sai da lista. No app, o cartão no Financeiro e a tela `/financeiro/nao-receberam` (`RequirePermission viewFinance`), com "Mandar pelo WhatsApp" abrindo a mesma mensagem pelo `wa.me` do dono.
**Tarefa 16 (comunicados):**

- **Escrever:** só dono e admin, pelo `POST /announcements` (token do usuário), que chama `create_announcement` (security definer): confere papel, turmas da escola e ativas, que há destinatário, e grava como `scheduled` com `send_at` de `announcement_send_at` (agora entre 08:00 e 21:00 no fuso da escola; antes, hoje às 08:00; depois, amanhã às 08:00; a mesma regra do `nextSendingTime` em `shared`, com os mesmos casos nos dois lados). O mesmo `request_id` devolve o comunicado já criado.
- **Quem recebe:** `announcement_recipients` (só uso interno, sem `execute` para o app): responsáveis dos alunos ativos com matrícula aberta no dia numa das turmas, ou de todos os alunos ativos na escola toda; um por responsável, com as turmas escolhidas dos filhos dele (para o `{turma}` do aviso). A prévia da tela é `announcement_recipient_count` (security definer, dono e admin, só a contagem).
- **Mandar:** `claim_announcement` trava o comunicado, confere `scheduled` e `send_at <= now()` (o relógio do banco), insere uma linha `queued` por responsável e canal (WhatsApp sempre, e-mail quando tem) com `ON CONFLICT DO NOTHING` na trava e marca `sent`; a segunda reserva não reserva nada. Quem chama: a rota, no horário, com o token do dono ou admin, que reserva, responde na hora (com `recipients`, quantos responsáveis entraram) e manda em segundo plano no mesmo processo (erro só no log; ao desligar, a API espera os envios em andamento; se cair, as linhas `queued` viram "não recebeu" depois de 15 minutos); ou o job `send-announcements` (service role), que só manda das 08:00 às 21:00. `finish_announcement_delivery` grava `sent` ou `failed` uma vez. Código em `apps/api/src/announcements/` (`deliverAnnouncement`), sem service role; o job em `apps/api/src/system/notifications/sendAnnouncements.ts`.
- **Cancelar:** `cancel_announcement` (dono e admin), só enquanto `scheduled`, com o comunicado travado: cancelar e reservar ao mesmo tempo, só um vale.
- **Aviso** (aprovado pelo Lucas): "Oi, {responsavel}! Aqui é da {escola}. Tem comunicado novo para {turma}: {titulo} Para ler completo, acesse: {link}" (sem link até a tarefa 17: "… {titulo} Qualquer dúvida, é só falar."); `{titulo}` leva a pontuação final. E-mail: assunto "Comunicado da {escola}: {titulo}", corpo com o aviso e o texto completo. "Copiar texto" (web) ou "Compartilhar texto" (celular) leva `*título*` e o texto, para o grupo da turma.
- **Envios:** `announcement_deliveries` (security invoker, dono e admin) devolve os totais por responsável e quem não recebeu (nenhum canal `sent`: todos `failed` ou `queued` há mais de 15 minutos), com nome e telefone para o `wa.me`. No detalhe, "Enviando para N responsáveis" enquanto há envio a caminho e, com 2 ou mais que não receberam, o envio guiado: abre o `wa.me` de um por vez, com "Próximo: {nome} ({i} de {N})", parar e continuar; "Aberto no WhatsApp" fica só na tela.

- **Consentimento (tarefa 17):** o WhatsApp automático (lembretes e avisos de comunicado) só sai para quem autorizou na página (`guardian_whatsapp_allowed`). Sem consentimento, `claim_notifications` e `claim_announcement` gravam a linha do WhatsApp como `skipped` (não sai, e a trava continua: o mesmo lembrete não sai depois); o e-mail segue como antes (decisão do Lucas, também para a revisão do advogado). `notification_failures` e `announcement_deliveries` separam as falhas de envio (`failed`/`not_received`) de quem ainda não autorizou (`without_consent`); quem autorizou depois sai do grupo do Financeiro. O dono manda o link da página pelo envio guiado do grupo, e a mensagem pelo `wa.me` dele.

## Decisões em aberto

- Provedor de pagamento: aguardando propostas (Asaas, Efí, Woovi). A tarefa 12 depende disso. Perguntar a cada um a regra de CNPJ para o Pix Automático.
- Provedor de WhatsApp: escolher junto com o de pagamento.
- Hospedagem da API: decidir na tarefa 1 (opções: Render, Railway, Fly.io).
- Pix Automático só para escola com CNPJ (`document_type = cnpj`); a regra exata de tempo de CNPJ depende do provedor.
- Verificar o domínio próprio no Resend e ligar a confirmação de e-mail antes do primeiro piloto. Hoje o dev usa o remetente de teste do Resend (só entrega no e-mail do dono da conta) e a confirmação está desligada; o app já trata a confirmação ligada (tela do código).
