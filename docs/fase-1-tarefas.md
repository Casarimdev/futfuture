# Fase 1: tarefas

Objetivo da Fase 1: **uma escolinha piloto cadastra seus alunos em minutos e recebe a mensalidade do mês pelo sistema.**

Regras:
- Faça as tarefas na ordem, salvo indicação. Uma branch e um PR por tarefa.
- Antes de começar, mostre o plano e espere o OK.
- Ao terminar, mude o status aqui e escreva um resumo no PR.
- Tarefas marcadas com ⚠️ mexem com dinheiro ou permissões: revisão linha a linha do Lucas antes do merge.
- Toda tela usa o tema e os componentes-base da tarefa 3, seguindo `docs/design-system.md`. Nada de cor, fonte ou tamanho escritos na mão.

## Ordem atual (revisada em 04/11/2026)

Os números das tarefas não mudam (os PRs citam eles); a ordem de execução é esta:

**Bloco 1 · Demo de gestão** (o que mostrar aos donos nas conversas)
**7 → 8 → 27 → 15 → 23**: alunos e responsáveis, importação, conserto do typecheck local, chamada (já no desenho da direção A no celular) e sequência de presença com "sumidos dos treinos".

**Bloco 2 · Cara de produto**
**22 → 20 → 28 → 21 → 29**: fundação visual da direção A e acabamento (início completo, início vazio com primeiros passos, busca). **Meta: pronto para mostrar aos donos na segunda, 9/11.** A web continua no Expo (decidido em 05/11: não há tempo para um app web separado, e o Expo na web chega ao nível do desenho).

**Ponto de decisão:** com a demo pronta e as conversas com os donos feitas, decidir se a cobrança é a próxima prioridade e qual provedor usar. Se a cobrança não se confirmar como dor, o Bloco 3 muda.

**Bloco 3 · Dinheiro e pais**
**24 → 31 → 30 → 32 → 9 → 10 → 11 → 14 → 16 → 17 → 12 → 13**: equipe (convidar treinador), correções do painel dos sumidos e do horário da turma, grade semanal das turmas, mensalidades, painel financeiro com exportação, provedor fake e webhook, notificações, comunicados, página do responsável, provedor real e Pix Automático. A tarefa 33 (ligação treinador ↔ turmas) está adiada.

**Bloco 4 · Antes do primeiro piloto**
**18 → 21 → 26 → 25 → 19**: onboarding completo, link direto, termos e privacidade no cadastro do dono, ambiente de produção (publicar app e site) e testes E2E.

Por que o visual vem depois da demo de gestão: o que valida o produto com os donos é cadastrar alunos, importar a planilha e fazer a chamada; e a decisão "web no Expo ou app web próprio" (tarefa 20) muda como o menu lateral e o topo da web são feitos. Se uma conversa com dono for marcada antes do Bloco 1 terminar, a tarefa 22 pode subir na fila.

A ficha do aluno com foto apareceu numa conversa e fica anotada para a fase 2 (foto de criança exige consentimento do responsável e acesso restrito).

### Fora do código, antes do primeiro piloto (Lucas)

- [ ] CNPJ do FUTFuture e um contador (o provedor de pagamento, a API oficial do WhatsApp e as contas de loja de apps pedem empresa; confirmar com o contador se o tipo de empresa permite a atividade de software).
- [ ] Provedor de pagamento escolhido (Asaas, Efí ou Woovi) e regra de CNPJ do Pix Automático confirmada.
- [ ] Verificação da empresa na Meta para a API oficial do WhatsApp (costuma levar dias ou semanas: começar cedo).
- [ ] Antes de ligar o WhatsApp real (decisão do Lucas na tarefa 14): cada responsável precisa ter dado consentimento para receber mensagens da escola (exigência da Meta), gravado em `consents`. Sem consentimento, só o `wa.me` pelo dono.
- [ ] Domínio próprio, verificado no Resend.
- [ ] Contas de desenvolvedor: Google Play (taxa única) e Apple (anual).
- [ ] Termos de uso, política de privacidade e contrato de tratamento de dados revisados por advogado. Inclui os rascunhos da página do responsável (`packages/shared/src/guardianTerms.ts`: termos, privacidade e o texto do consentimento do WhatsApp; versão `rascunho-2026-11-17`, com o selo "Texto provisório" na página) e a regra da tarefa 17 de que o e-mail automático continua saindo para quem não autorizou o WhatsApp. Depois da revisão: versão nova (migração) e `GUARDIAN_TERMS_DRAFT = false`.

## Resumo

| # | Tarefa | Depende de | Status |
| --- | --- | --- | --- |
| 1 | Estrutura do monorepo, ferramentas e CI | | feita |
| 2 | ⚠️ Banco: escolas, membros e RLS com teste de isolamento | 1 | feita |
| 3 | Tema e componentes-base | 1 | feita |
| 4 | Login do dono | 2, 3 | feita |
| 5 | Onboarding passo 1: criar a escola | 4 | feita |
| 6 | Turmas | 5 | feita |
| 7 | Alunos e responsáveis | 6 | feita |
| 8 | Importação de alunos por planilha ou lista colada | 7 | feita |
| 9 | ⚠️ Mensalidade por aluno e geração mensal de cobranças | 7 | feita |
| 10 | Painel financeiro, baixa manual e exportação de dados | 9 | feita |
| 11 | ⚠️ Interface de pagamento, provedor fake e webhook | 9 | feita |
| 12 | ⚠️ Provedor real em sandbox: Pix comum | 11 + provedor escolhido | bloqueada |
| 13 | ⚠️ Pix Automático | 12 | bloqueada |
| 14 | Notificações e lembretes de cobrança | 9 | feita |
| 15 | Chamada rápida | 6 | feita |
| 16 | Comunicados | 14 | feita |
| 17 | Página do responsável (sem instalar nada), cor da escola e consentimento LGPD | 11, 14 | feita |
| 18 | Onboarding completo em 3 passos | 5, 8, 9 | a fazer |
| 19 | Testes E2E do fluxo principal | 18 | a fazer |
| 20 | Acabamento visual da direção A (início completo, busca, telas finais) | 15, 22 | feita |
| 21 | Link direto e recarregar a página mantêm a tela | 5 | feita |
| 22 | Fundação visual da direção A (tema, moldura web e celular, componentes) | 15 | feita |
| 23 | Sequência de presença e "sumidos dos treinos" | 15 | feita |
| 24 | ⚠️ Equipe: convidar treinador e administrador | 5 | feita |
| 25 | Ambiente de produção: publicar app, site e API | 19, 21 | a fazer |
| 26 | Termos de uso e privacidade no cadastro do dono | 4 | a fazer |
| 27 | Typecheck local que não depende de arquivo gerado | 1 | feita |
| 28 | Dados de demonstração: um mês de chamadas (só desenvolvimento) | 20 | feita |
| 29 | Landing page pública (web) | 21, 22 | feita |
| 30 | Grade semanal das turmas (calendário) | 6, 24 | a fazer |
| 31 | Correções: painel dos sumidos e horário no cadastro da turma | 6, 23 | feita |
| 32 | ⚠️ Nome do professor na equipe | 24 | feita |
| 33 | ⚠️ Ligação treinador ↔ turmas | 16, 24 | a fazer |

---

## 1. Estrutura do monorepo, ferramentas e CI

**Objetivo:** projeto rodando no Windows com um comando, testes e lint funcionando, CI no GitHub.

**Escopo:**
- pnpm workspaces com `apps/app` (Expo + Expo Router + TypeScript), `apps/api` (Fastify + TypeScript), `packages/shared` (Zod).
- ESLint, Prettier, `tsconfig` base com `strict`.
- Vitest em `api` e `shared`; jest-expo em `app`.
- Scripts na raiz: `dev`, `test`, `lint`, `typecheck`, `db:migrate`, `db:test`. Todos funcionando no Windows (usar `cross-env` e `rimraf` quando precisar).
- `.gitattributes` com `* text=auto eol=lf`, `.gitignore`, `.env.example`.
- GitHub Actions: install, lint, typecheck, test em cada PR.
- Rota `GET /health` na API e uma tela "FUTFuture" no app.
- Supabase CLI como dependência de desenvolvimento da raiz (`pnpm supabase ...`), com `supabase/config.toml` apontando para o projeto de dev.

**Pronto quando:**
- `pnpm install && pnpm dev` sobe app (web) e API no Windows.
- `pnpm test`, `pnpm lint` e `pnpm typecheck` passam.
- CI verde no primeiro PR.
- Seção "Comandos" do `CLAUDE.md` atualizada.

## 2. ⚠️ Banco: escolas, membros e RLS com teste de isolamento

**Objetivo:** a base do isolamento por escola, provada por teste.

**Escopo:**
- Migração com `schools`, `school_members` e a função `is_member` (ver `docs/arquitetura.md`).
- RLS ligado e políticas para as duas tabelas, com os `grant` explícitos para `authenticated` (o projeto não expõe tabelas novas automaticamente; ver "Isolamento por escola" em `docs/arquitetura.md`).
- Política especial: um usuário autenticado pode criar uma escola e, na mesma operação, virar `owner` dela (função `create_school` com `security definer`, que faz os dois inserts).
- Testes de RLS (`pnpm db:test`) com dois usuários e duas escolas.
- `seed.sql` com duas escolas fictícias.

**Pronto quando:**
- Usuário A não lê, não altera e não apaga nada da escola B, provado por teste.
- Usuário sem escola não vê nenhuma escola.
- Só o `owner` gerencia membros.

## 3. Tema e componentes-base

**Objetivo:** o visual do FUTFuture pronto para usar em qualquer tela, sem ninguém escrever cor ou tamanho na mão.

**Escopo:**
- Tema em `apps/app/src/theme/` gerado a partir de `design/tokens.json` (claro e escuro; claro é o padrão). Um teste falha se os valores do tema e do JSON divergirem.
- Fontes Inter e Barlow Condensed com `expo-font` (`@expo-google-fonts/inter`, `@expo-google-fonts/barlow-condensed`). Ícones com `lucide-react-native` (e `react-native-svg`). Essas bibliotecas já estão aprovadas.
- Funções puras em `packages/shared`, com testes: `formatBRL(cents)` (`15000` → `R$ 150,00`, `125000` → `R$ 1.250,00`) e `contrastRatio(hexA, hexB)` com `pickOnColor(hex)` (devolve branco ou `ink` para garantir 4,5:1).
- `SchoolThemeProvider`: recebe a cor da escola e troca `brand` por `school` nas telas do responsável, usando `pickOnColor` para o texto.
- Componentes: `Screen`, `Button` (principal e secundário; estados pressionado, desabilitado e carregando), `StatusChip` (os 5 status de cobrança), `Card`, `ListRow`, `TextField`, `Money`, `TabBar`. Regras em `docs/design-system.md`.
- Tela de catálogo só em desenvolvimento (`/dev/componentes`) mostrando todos os componentes nos dois temas.
- Regra de lint ou teste que falha se aparecer cor hexadecimal fora de `apps/app/src/theme/`.

**Pronto quando:**
- O catálogo abre na web e no Android (Expo Go) com as fontes certas.
- Testes de componente cobrem os estados do botão e os 5 chips (palavra e ícone, não só cor).
- `pickOnColor` devolve `ink` para uma cor clara (ex.: #FACC15) e branco para uma escura (ex.: #1D4ED8), provado por teste.

## 4. Login do dono

**Objetivo:** dono cria conta e entra pelo app e pela web.

**Escopo:**
- Supabase Auth com e-mail e senha, e recuperação de senha.
- Telas: criar conta, entrar, esqueci a senha. Textos em português.
- Sessão persistente no app.
- O Expo só lê o `.env` da pasta `apps/app`, e o nosso fica na raiz. Fazer as variáveis `EXPO_PUBLIC_` do `.env` da raiz chegarem ao app sem duplicar o arquivo e sem nunca levar a `SUPABASE_SECRET_KEY` para o app.
- Após o login: sem escola → onboarding (tarefa 5); com escola → início.
- Middleware na API que valida o token e cria o cliente Supabase com o token do usuário.

**Pronto quando:**
- Dá para criar conta, sair e entrar de novo no Android (Expo Go) e na web.
- Rota protegida da API recusa requisição sem token (401) e aceita com token válido.

## 5. Onboarding passo 1: criar a escola

**Objetivo:** o dono cria a escola informando só o essencial.

**Escopo:**
- Tela com: nome da escola (obrigatório), telefone/WhatsApp (obrigatório), cidade e estado (opcionais). Nada de CPF, CNPJ, localização ou categorias aqui.
- Chama `create_school`.
- **Não deixar criar escola duplicada.** Hoje o `AuthProvider` trata erro de rede na checagem de escola como "sem escola" e manda para o onboarding. Um dono com escola, abrindo o app sem internet, cairia no onboarding e poderia criar uma segunda escola. Corrigir: erro na checagem mostra "Sem conexão. Tente de novo" com botão de tentar de novo, nunca o onboarding; e antes de chamar `create_school`, conferir de novo se o usuário já tem escola. Teste para os dois casos.
- Tela inicial mínima com o nome da escola e os atalhos do Modo Essencial: Turmas, Alunos, Financeiro, Chamada, Comunicados.

**Pronto quando:**
- Do cadastro da conta até a tela inicial da escola em menos de 1 minuto.
- Teste de componente da tela e teste da função no banco.

## 6. Turmas

**Escopo:**
- Criar, editar, arquivar e listar turmas: nome, dias da semana, horário de início e fim. Categoria e limite de alunos opcionais.
- Migração `class_groups` com RLS e teste de isolamento.

**Pronto quando:**
- Uma turma é criada em menos de 30 segundos, sem campo obrigatório além de nome, dias e horário.

## 7. Alunos e responsáveis

**Escopo:**
- Migrações `guardians`, `students`, `enrollments` com RLS e testes de isolamento.
- Cadastro de aluno: nome do aluno, turma, nome e telefone do responsável são obrigatórios. Data de nascimento, CPFs e e-mail opcionais.
- Se o telefone do responsável já existe na escola, reaproveitar o responsável (irmãos).
- Lista de alunos com busca e filtro por turma. Editar, inativar, trocar de turma.
- Arquivar uma turma que tem alunos ativos precisa avisar antes: "Esta turma tem 12 alunos. Mova os alunos antes ou arquive mesmo assim?" (na tarefa 6 a turma arquiva sem perguntar, porque ainda não há alunos).
- Validação com Zod em `packages/shared` (telefone brasileiro → E.164).

**Pronto quando:**
- Cadastrar um aluno leva menos de 30 segundos.
- Dois irmãos com o mesmo telefone ficam ligados ao mesmo responsável.

## 8. Importação de alunos por planilha ou lista colada

**Objetivo:** o dono sobe 80 alunos em minutos. Diferencial principal contra o concorrente.

**Escopo:**
- Parser em `packages/shared`, com testes unitários extensos, aceitando:
  - CSV e XLSX (ex.: planilha exportada do Google Sheets ou Excel). O CSV salvo pelo Excel em português costuma vir separado por `;` e em Windows-1252, não UTF-8: detectar o separador e a codificação para os acentos não quebrarem.
  - Texto colado, uma pessoa por linha, como vem de uma lista do WhatsApp: `João Silva - (11) 91234-5678 - mãe Maria`.
  - Datas como `12/03/2017` e como número de série do Excel.
- Leitura do arquivo no próprio aparelho: o arquivo não sobe para o servidor e não é guardado; só as linhas já lidas vão para a confirmação. Biblioteca para XLSX precisa de OK (o pacote `xlsx` do npm está parado numa versão com falhas de segurança conhecidas; propor alternativa).
- **Colunas do modelo** (nesta ordem): Nome do aluno, Nome do responsável, Telefone do responsável (WhatsApp), Turma, Data de nascimento, Valor da mensalidade. Obrigatórias: as três primeiras. CPF fica fora do modelo (dado mínimo); se a planilha tiver CPF, a coluna é ignorada com aviso.
- **Planilha do próprio dono também vale:** o modelo é o caminho recomendado, mas o dono pode subir a planilha que já tem. Mapeamento de colunas com sugestão automática por sinônimos (ex.: "Aluno", "Atleta", "Nome" → nome do aluno; "Mãe", "Pai", "Responsável" → responsável; "Celular", "WhatsApp", "Fone" → telefone). Se tudo for reconhecido, a tela de mapeamento nem aparece; só aparece quando faltar coluna obrigatória ou houver dúvida. Planilha com "Nome" e "Sobrenome" separados: junta os dois.
- **Validação de cada linha**, com o número da linha igual ao da planilha ("linha 14"): nome do aluno e do responsável sem números nem símbolos (acentos, hífen, apóstrofo e espaço valem: "Ana-Luísa D'Ávila" é válido); telefone brasileiro reconhecível; data real e não no futuro; turma conhecida ou escolhida. Erro impede a linha; aviso não impede (ex.: aluno só com o primeiro nome, responsável com nomes diferentes para o mesmo telefone). A validação roda no aparelho, na hora (centenas de linhas levam milissegundos), com "Lendo a planilha…" enquanto lê o arquivo.
- **Valor da mensalidade:** a tabela de mensalidades só nasce na tarefa 9. Nesta tarefa a coluna é reconhecida e ignorada, com o aviso na prévia: "Os valores de mensalidade ficam para quando você configurar a cobrança." A tarefa 9 reaproveita o parser para importar só os valores.
- **Turmas:** o nome da turma na planilha é casado com as turmas ativas da escola (sem acento e sem diferença de maiúsculas). Nome que não existe: o dono escolhe na prévia uma turma existente para ele ou deixa os alunos sem turma (criar turma pede dias e horário, então não se cria turma pela importação). Planilha sem coluna de turma: o dono escolhe uma turma para todos ou "Sem turma".
- **Mesmas regras do cadastro (tarefa 7):** telefone do responsável obrigatório; mesmo telefone = mesmo responsável (irmãos, inclusive com responsável já cadastrado antes); o mesmo telefone com nomes diferentes na planilha vira um responsável só, com aviso na prévia.
- **Importar duas vezes não duplica:** aluno com o mesmo nome (sem acento e maiúsculas) e o mesmo telefone de responsável já existente na escola aparece na prévia como "já cadastrado" e não é criado de novo.
- Tela de prévia: linhas válidas, linhas com problema e o motivo, possibilidade de corrigir na própria tela.
- Confirmação pela API (com o token do usuário), que chama uma função do banco: cada linha num ponto de salvamento próprio, para uma linha que falhar no banco não desfazer as outras; devolve o resultado por linha e grava em `imports`. Limite de linhas por importação (ex.: 500).
- `imports.errors` guarda só o número da linha e o motivo (código), nunca nome, telefone ou CPF.
- Modelo de planilha para baixar, com exemplos fictícios.

**Pronto quando:**
- Importar 100 alunos de uma planilha leva menos de 3 minutos, do upload à confirmação.
- Telefones em formatos variados (`11912345678`, `(11) 91234-5678`, `+55 11 9 1234-5678`) são reconhecidos.
- Linha inválida não impede a importação das válidas.
- Um CSV salvo pelo Excel em português (com `;` e acentos) é lido certo.
- Importar a mesma planilha duas vezes não cria nenhum aluno a mais.

**Pendente (Lucas):** exportar as planilhas de exemplo do Google Sheets e do LibreOffice (`packages/shared/test/fixtures/import/README.md`); os testes já existem e rodam quando os arquivos entrarem. Acabamento visual da importação vai junto com a tarefa 20.

## 9. ⚠️ Mensalidade por aluno e geração mensal de cobranças

**Escopo:**
- Migrações `tuition_plans` e `invoices` com RLS e testes.
- Definir mensalidade por aluno e "aplicar o mesmo valor para a turma inteira".
- Importar os valores de mensalidade de uma planilha, reaproveitando o parser da tarefa 8 (casando pelo nome do aluno e telefone do responsável).
- Desconto por percentual (irmão, bolsa, outro). Bolsa integral não gera cobrança.
- Funções puras em `shared`: cálculo de vencimento do mês e valor com desconto, com testes (inclui fevereiro e dia 28).
- Job `generate-monthly-invoices` idempotente. Rodar duas vezes não duplica.
- Job `mark-overdue`.
- Nesta tarefa as cobranças nascem sem provedor (`provider` nulo).

**Pronto quando:**
- Rodar o job duas vezes no mesmo dia gera exatamente uma cobrança por aluno ativo por mês.
- Testes cobrem desconto, bolsa integral, aluno inativo e mudança de valor no meio do mês (vale a partir do mês seguinte).

**Feito (13/11/2026):** migração `20261113120000_tuition_plans_and_invoices` com `tuition_plans` em versões (uma linha por aluno e mês de início; vale no mês a de maior `start_month`) e vencimento de 1 a 31 (em mês curto, o último dia; o `due_day` até 28 do desenho antigo saiu), `invoices` única por aluno e mês, sem provedor. Só dono e administrador leem; ninguém escreve direto: mensalidade pelas funções `set_tuition_plan`, `set_class_group_tuition` e `import_tuition_plans`, cobrança só pelos jobs. Gatilhos conferem a cobrança nova (aluno ativo, responsável atual, versão do mês, valor com desconto), travam os dados e o status depois de criada e impedem mudar versão já cobrada. Regras puras em `packages/shared/src/tuition.ts` (vencimento, fevereiro e dia 31, cobrança que nasce no meio do mês vence no dia, desconto em centavos com os mesmos casos do gatilho, regra do mês de início, plano do mês com o motivo de quem fica de fora, leitura de valor em reais sem float). Importação dos valores reaproveitando o parser da tarefa 8 (nome e telefone do responsável). API com o token do usuário (`PUT /students/:id/tuition-plan`, `PUT /class-groups/:id/tuition-plan`, `POST /imports/tuition`); jobs `generate-monthly-invoices` e `mark-overdue` em `apps/api/src/system/jobs/`, rodados à mão por `pnpm --filter @futfuture/api job`. `pnpm lint` agora falha se a service role aparecer fora de `apps/api/src/system/` e `supabase/tests/` (`scripts/check-service-role.mjs`). Telas: cartão na ficha do aluno, mensalidade do aluno, da turma e importar mensalidades, todas em `/dev/telas`. Testes de banco de isolamento, do coach sem acesso, da trava (inclusive em paralelo) e dos jobs contra o banco de dev; teste manual do Lucas (cobrança nascendo com vencimento hoje e sem duplicar na segunda rodada, mudança indo para dezembro, desconto, turma inteira, treinador sem acesso). Testes do app instáveis na suíte inteira: causa (memória) e correção (`maxWorkers: "50%"`) registradas na tarefa 25. **Ficou de fora:** agendar os jobs (tarefa 25; por enquanto, à mão); valor proporcional para quem entra no meio do mês (fase 2; na fase 1 paga o mês cheio, com vencimento no dia em que a cobrança nasce); painel financeiro e baixa manual (tarefa 10); provedor de pagamento (tarefas 11 e 12).

## 10. Painel financeiro, baixa manual e exportação de dados

**Escopo:**
- Painel do mês: esperado, recebido, pendente, atrasado, com valores e quantidades.
- Lista de cobranças filtrável por status e turma; a lista de atrasados mostra dias de atraso e telefone do responsável.
- "Marcar como pago por fora" (dinheiro, Pix direto): vira `paid_manual`, sem taxa.
- Cancelar cobrança.
- **Exportar dados:** um botão que baixa planilhas (CSV) com alunos, responsáveis, turmas e cobranças da escola. Os dados são da escola e ela leva quando quiser.
- **O coach não vê o financeiro (tarefa 24):** a rota do painel usa `RequirePermission` com `viewFinance` (link direto mostra o aviso, sem ler cobranças) e o item Financeiro do menu ganha o `href` mantendo o `requires: 'viewFinance'` de `navItems.ts`; teste com o coach.
- **Barra inferior do celular (decisão do Lucas na tarefa 24):** quando o Financeiro entrar na barra, a Equipe sai dela e vai para um "Mais" ou para o menu da escola. A barra fica com os itens de uso semanal que já existem (incluindo a Chamada), sem a Equipe e com o Financeiro. Se passar de 5 itens, a decisão de qual vai para o "Mais" é desta tarefa.

**Pronto quando:**
- Os números do painel batem com a soma das cobranças, provado por teste.
- A exportação traz só dados da própria escola (teste) e abre certo no Excel e no Google Sheets (acentos e vírgula decimal).

**Feito (14/11/2026), tratada como ⚠️:** migração `20261113180000_invoice_manual_actions_and_export` (revisada linha a linha e aplicada pelo Lucas) com as colunas `closed_by`, `cancelled_at`, `reopened_at` e `reopened_by` em `invoices` e os checks delas; `invoices_guard_update` com uma única exceção, o "desfazer pagamento por fora" (só com `reopened_at` novo, campos do pagamento limpos e a situação certa para o vencimento); funções `security definer` `mark_invoice_paid_manual` (data de até 60 dias atrás até hoje, padrão hoje no fuso da escola, valor cheio), `undo_manual_payment`, `cancel_invoice` e `deactivate_student` (inativa e, se o dono escolher, cancela as em aberto na mesma transação), todas por `invoice_for_edit` ou checagem equivalente (outra escola recebe "não encontrada", o coach 42501); leituras `security invoker` `finance_invoices` e `school_export`, cada uma devolvendo um jsonb só. Regras puras em `packages/shared/src/finance.ts` (situação efetiva com a pendente vencida como atrasada, dias de atraso, resumo do mês, filtros, data da baixa, mensagens de erro por `code` e `hint`) e o .xlsx em `packages/shared/src/export` (fflate, sem biblioteca nova; texto em `inlineStr`, dinheiro escrito a partir dos centavos por conta inteira com formato de real, datas como data). App: Financeiro na barra de baixo do celular e a Equipe no fim do Início (só o dono); rotas `/financeiro` e `/financeiro/[id]` bloqueadas para o coach, inclusive por link direto (o teste confere que nada é lido); cartões do Início com os números reais quando o modo demonstração está desligado; painel do mês com mês anterior e próximo, resumo (esperado, recebido, pendente, atrasado, com valor e quantidade, e as atrasadas de outros meses à parte), filtros de situação e de turma (com "Sem turma"), lista com palavra e ícone, dias de atraso e telefone; detalhe da cobrança com "Marcar como pago por fora" (campo de data nativo na web e com máscara no celular, `DateField`), "Desfazer pagamento por fora" e "Cancelar cobrança", cada um com confirmação; ficha do aluno com a escolha das cobranças em aberto ao inativar; "Exportar dados" no Financeiro (download na web, compartilhar no celular). Telas novas em `/dev/telas`, conferidas a 390 e 1440 px (inclusive o caminho baixa, desfazer e cancelar a 1440 e a tela vazia nos dois tamanhos). Skills de design: `design-taste-frontend` na composição (feita para sites; só as regras gerais: uma ação principal por tela, um estilo de cartão, bordas iguais) e `web-design-guidelines` na revisão (corrigida a mensagem de sucesso, que não era anunciada ao leitor de tela). Testes: banco (`supabase/tests/finance.test.ts`: isolamento entre escolas, coach sem acesso nas funções, transições, datas da baixa, desfazer e as recusas do gatilho, baixa e cancelamento simultâneos, inativação com e sem cancelar, `finance_invoices` igual à leitura pela service role, `school_export` sem `document`/`notes` e só da própria escola, volume com limite de tempo; `pnpm db:test` com 323 verdes e 1 pulado), shared (703 verdes, 2 pulados; números do painel iguais à soma das cobranças, centavos para o .xlsx sem float, a planilha volta pela leitura da tarefa 8) e app (564 verdes). Teste manual do Lucas: o .xlsx no Excel e no Google Sheets (abas, acentos, valores somando, datas ordenando, sem CPF) e o fluxo no dev (baixa com data passada, desfazer, cancelar, inativar com as duas escolhas, treinador sem acesso). **Ficou de fora:** pagamento parcial; cancelar também no provedor (tarefa 11); "Cobrar pelo WhatsApp" automático (tarefa 14; aqui segue o link `wa.me`); agendar o `mark-overdue` (tarefa 25; até lá a tela mostra a pendente vencida como atrasada); mês e filtros do Financeiro no endereço da página (registrado na tarefa 25); a exportação na forma de CSV, que o escopo citava, saiu como um .xlsx de 4 abas por decisão do Lucas (texto não vira fórmula, sem o risco de injeção do CSV).

## 11. ⚠️ Interface de pagamento, provedor fake e webhook

**Escopo:**
- Interface `PaymentProvider` (ver `docs/arquitetura.md`).
- `FakePaymentProvider` com QR Code e copia e cola fictícios e um comando ou rota de dev para simular pagamento.
- Rota de webhook com validação de assinatura, gravação em `payment_events` e idempotência.
- Ao gerar cobrança, criar a cobrança Pix no provedor configurado.
- Código com service role isolado em `apps/api/src/system/`.

**Pronto quando:**
- Fluxo completo com o provedor fake: cobrança criada, pagamento simulado, webhook recebido, cobrança `paid`.
- O mesmo webhook enviado duas vezes não processa duas vezes (teste).
- Webhook com assinatura inválida é recusado (teste).

**Feito (16/11/2026):** migrações `20261114120000_payment_events_and_pix_charges` e `20261116120000_invoices_provider_paid_null_method` (revisadas linha a linha e aplicadas pelo Lucas). `invoices` ganhou `pix_copy_paste` e `pix_expires_at`, o Pix gravado uma vez só (`invoices_guard_update`, hint `invoice_charge_immutable`), única por (`provider`, `provider_charge_id`), e o check `invoices_provider_paid` (`paid` só com método Pix, cobrança no provedor e valor exato). A segunda migração corrige esse check, que deixava passar `paid` com `method` nulo: em SQL, um check que dá NULL passa. O buraco foi achado pelo teste de banco, e todos os checks de `invoices`, `tuition_plans` e `payment_events` foram revistos (só esse estava errado). `payment_events` sem o corpo do provedor (só os campos normalizados e o sha256 do corpo), única por (`provider`, `provider_event_id`), sem acesso para o app. `record_payment_event` (só service role) grava o evento e dá baixa numa transação: evento repetido devolve `duplicate`; valor diferente, cobrança encerrada, já paga ou não achada ficam registrados sem mudar a cobrança. API: interface `PaymentProvider` (`createPixCharge`, `cancelCharge`, `parseWebhook`) e `FakePaymentProvider` em `apps/api/src/payments/` (Pix fictício, HMAC-SHA256 com 5 min de tolerância, recusado em produção); `POST /webhooks/payments/:provider` em `apps/api/src/system/webhooks/` (assinatura validada sobre o corpo cru antes de tudo, 401 sem gravar nada, log só com ids e códigos); job `create-pix-charges`, que o `generate-monthly-invoices` chama logo depois de inserir; simulador `payment:simulate` (`--amount`, `--event`, `--repeat`). Nenhuma biblioteca nova. Testes: API (109 verdes: assinatura, rota, Pix no job, argumentos) e banco (`supabase/tests/payments.test.ts`: isolamento, baixa, o mesmo evento em sequência e 5 iguais ao mesmo tempo, dois eventos do mesmo pagamento e webhook contra baixa por fora ao mesmo tempo, valor diferente, cobrança encerrada e não achada, gatilho e checks relendo a linha depois de cada recusa, fluxo completo pelo `buildApp`). `pnpm db:test` verde. Teste manual do Lucas: Pix gerado, pagamento simulado virando pago, `--repeat` com `duplicate` no log, `--amount 1` com `amount_mismatch` e a cobrança aberta, log só com ids e códigos. **Ficou de fora:** provedor real e conta por escola (tarefa 12); aviso ao dono dos eventos `invoice_closed` e `amount_mismatch`, e o cancelamento do Pix no provedor ao cancelar ou dar baixa por fora (registrados no "Pronto quando" da tarefa 12, antes do provedor real); Pix Automático (13); notificação "pagamento confirmado" (14); mostrar o Pix ao responsável (17); agendar os jobs (25). Os eventos sem escola (`invoice_not_found`, `ignored`) que os testes criam ficam no dev, só com ids fictícios, porque ninguém apaga `payment_events`.

## 12. ⚠️ Provedor real em sandbox: Pix comum

**Bloqueada até o provedor ser escolhido.**

**Escopo:** implementar `PaymentProvider` para o provedor escolhido em sandbox: conta por escola, cobrança Pix, webhook, split da nossa taxa.

**Pronto quando:**
- O fluxo da tarefa 11 funciona contra o sandbox do provedor, com testes de contrato.
- **Antes do provedor real** (decisão do Lucas na tarefa 11):
  - O dono é avisado no Financeiro dos eventos `invoice_closed` e `amount_mismatch` de `payment_events` (dinheiro recebido por cobrança paga por fora, cancelada ou com valor diferente), com o que fazer: devolver o valor ao responsável ou conferir a cobrança.
  - "Cancelar cobrança" e "Marcar como pago por fora" cancelam também o Pix no provedor (`cancelCharge`), para o responsável não pagar uma cobrança já encerrada.

## 13. ⚠️ Pix Automático

**Bloqueada até a tarefa 12.**

**Escopo:**
- Primeira cobrança do responsável oferece "pagar e ativar o débito automático".
- Tabela `recurring_authorizations`, job `charge-recurring`, tratamento de autorização recusada ou cancelada (volta para Pix comum).
- Painel mostra, por turma, quantos responsáveis estão no automático.
- **Elegibilidade:** só empresa (CNPJ) pode receber por Pix Automático, e alguns provedores exigem CNPJ com 6 meses ou mais (confirmar a regra do provedor escolhido). Escola que não se encaixa não vê a opção quebrada: fica no Pix comum com lembretes, e o painel explica em uma frase o que falta para ativar.

**Pronto quando:** em sandbox, um responsável autoriza uma vez e a cobrança do mês seguinte é paga sem ação dele.

## 14. Notificações e lembretes de cobrança

**Escopo:**
- Interface `NotificationSender` com `FakeNotificationSender`.
- Tabela `notification_log`.
- Job `send-reminders`: cobrança criada, 3 dias antes, no dia, 1, 7 e 15 dias depois, pagamento confirmado. Sempre com o link de pagamento.
- WhatsApp ligado por padrão; e-mail quando houver.
- Antes do provedor de WhatsApp estar pronto (a verificação na Meta demora), os botões "Cobrar pelo WhatsApp" e "Mandar mensagem" abrem o WhatsApp do próprio dono com a mensagem pronta (link `wa.me`), como na tarefa 23. O envio automático entra quando o provedor estiver aprovado.
- Painel "quem não recebeu": responsáveis cuja última notificação falhou.
- Textos das mensagens em `shared`, revisados pelo Lucas.

**Pronto quando:** com o sender fake, uma cobrança gera exatamente os lembretes previstos, sem duplicar, e pagamento confirmado interrompe os lembretes.

**Feito (16/11/2026):** migração `20261117120000_notification_log` (revisada e aplicada pelo Lucas): `notification_log` só com cobrança, responsável, tipo, canal, status e datas (sem texto, telefone ou e-mail), com a trava única por (cobrança, tipo, canal); só dono e admin leem, ninguém do app escreve. `claim_notifications` (só service role) reserva os envios conferindo a cobrança travada (lembrete só em aberta, `paid` só em paga, e-mail só com e-mail); `finish_notification` grava `sent` ou `failed` uma vez; `notification_failures` (security invoker, dono e admin) devolve quem teve a última rodada sem nenhum canal enviado. Regras e textos em `packages/shared/src/notifications.ts`: o lembrete do dia no fuso da escola (criada até 4 dias antes, 3 a 1 dia antes, no dia, 1 a 6, 7 a 14 e 15 a 21 dias depois; tipo que ficou para trás não sai atrasado), aviso de pago até 2 dias depois do pagamento, horário do aviso pelo webhook das 08:00 às 21:00 no fuso da escola, WhatsApp sempre e e-mail quando houver, e os templates aprovados pelo Lucas, com e sem link (o `overdueMessage` passou a usar o de atraso, com o mesmo texto). API: `NotificationSender` e `FakeNotificationSender` (`apps/api/src/notifications/`; não imprime texto nem destino, recusado em produção, `NOTIFICATION_FAKE_FAIL` para testar falhas no dev), `paymentLinkFor` devolvendo `null`, job `send-reminders` (reserva antes de mandar; falha fica `failed` e não se repete) e aviso de pago logo depois do webhook. Log só com ids, tipos, canais, códigos e contagens. App: cartão "Mensagens que não chegaram" no Financeiro e a tela `/financeiro/nao-receberam` (só dono e admin; o coach por link direto vê o aviso sem leitura), com "Mandar pelo WhatsApp" abrindo a mesma mensagem pelo `wa.me` do dono; telas em `/dev/telas`, conferidas a 390 e 1440 px. Skills de design: `design-taste-frontend` só nas regras gerais (feita para sites) e `web-design-guidelines` na revisão (corrigido o rótulo da linha, que continuava "não chegou" para o leitor de tela depois de abrir o WhatsApp). Testes: banco (`supabase/tests/notifications.test.ts`: isolamento, trava em sequência e 5 reservas ao mesmo tempo, três `send-reminders` ao mesmo tempo com o store real, pago, pago por fora, cancelada, baixa desfeita, resultado só a partir de `queued`, painel, aviso do webhook dentro e fora do horário, volume com limite de tempo; `pnpm db:test` verde), shared (simulação dia a dia, fuso e meia-noite, horário 07:59/08:00/21:00/21:01, textos), API (30 dias de job, jobs simultâneos, log sem dado pessoal, webhook) e app (cartão, lista, `wa.me`, coach). Teste manual do Lucas: job sem reenviar na segunda rodada, aviso de pagamento pelo webhook, painel com o envio fake falhando, treinador bloqueado, logs sem dados pessoais. **Ficou de fora:** provedor real de WhatsApp e e-mail (sem chave); o link de pagamento (tarefa 17, que liga o `paymentLinkFor`); agendar o `send-reminders` às 09:00 (tarefa 25); aviso de pago na hora da baixa por fora (sai no job seguinte); liga e desliga do WhatsApp por escola; repetir sozinho o envio que falhou (decisão do Lucas: aparece no painel); comunicados (tarefa 16, que vai ampliar o `notification_log`).

## 15. Chamada rápida

**Escopo:**
- Migrações `sessions` e `attendance` com RLS e testes. As duas com `school_id` e chaves compostas (como na tarefa 7): treino, turma e aluno sempre da mesma escola.
- **Treino criado na hora, sem job:** o treino (`session`) de uma turma num dia nasce quando alguém abre a chamada, cancela o treino ou salva a chamada, por função no banco (`security invoker`), única por (`class_group_id`, `date`). A agenda (quais dias têm treino) sai dos `weekdays` da turma. Assim a Fase 1 não precisa do job `generate-sessions` nem de agendador; treino sem chamada simplesmente não tem registro.
- **Que dias:** a tela de chamada mostra os treinos de hoje (no fuso da escola) e permite escolher um treino dos últimos 7 dias pela turma (o dono que esquece de fazer a chamada no dia). Nunca dia futuro, salvo para cancelar (ex.: feriado na semana que vem). Dia que não é dia de treino da turma não aparece.
- **Quem entra na lista:** alunos com matrícula na turma naquele dia: `start_date <= dia` e (`end_date` nula ou `end_date > dia`). Quem trocou de turma hoje aparece só na turma nova. Sem filtro de aluno ativo: inativar já encerra as matrículas hoje, então o aluno inativado sai da chamada de hoje em diante e continua na dos dias em que estava matriculado (dá para corrigir a presença dele). A função de salvar recusa aluno que não está matriculado na turma naquele dia.
- Tela de chamada no celular: lista da turma, todos começam como presentes, um toque alterna presente/faltou, segurar marca falta justificada. Segurar não se descobre sozinho: texto curto na tela ("Segure o nome para falta justificada") e, para o leitor de tela, ações nomeadas (presente, faltou, falta justificada). Salvar.
- **Salvar de novo substitui:** refazer ou corrigir a chamada (no mesmo dia ou nos últimos 7) grava por cima, aluno por aluno, com `marked_by` de quem salvou. Duas pessoas salvando a mesma chamada: vale a última.
- A tela de chamada já segue o desenho da direção A no celular: `docs/design/direcao-a-chamada-celular.png` e `docs/design-direcao-a.md` (topo escuro com turma, horário e placar de presentes; selo Presente/Faltou com ícone; "Salvar chamada" fixo no rodapé). Se faltar token ou componente para isso, criar o mínimo necessário no tema (os tokens de `frame` já estão definidos em `docs/design-direcao-a.md`), sem escrever cor na mão. **A sequência em laranja não entra aqui:** é da tarefa 23; deixar o espaço na linha do aluno.
- Cancelar um treino (chuva, feriado) com motivo, inclusive de um dia futuro. Treino cancelado não pede chamada; descancelar é possível enquanto não tiver chamada.
- **Conexão ruim:** a lista da turma fica guardada no aparelho depois de aberta uma vez (só id, nome do aluno e turma; nada de telefone, CPF ou nascimento). Salvar sem internet guarda a chamada numa fila no aparelho (só ids e status) e mostra "Chamada guardada no celular. Ela vai ser enviada quando a internet voltar."; a fila tenta de novo quando o app volta para a frente, quando a tela abre e a cada 30 s enquanto houver pendência, sem biblioteca nova. O envio é idempotente (turma + dia + aluno), então mandar duas vezes não duplica. A fila é limpa ao sair da conta.
- Treinador (`coach`) faz chamada e cancela treino; não edita turmas nem alunos. O convite de treinador é a tarefa 24; até lá, testar com membro criado no banco de dev.

**Pronto quando:** chamada de uma turma de 15 alunos em menos de 30 segundos. Funciona com conexão ruim: salvar sem internet, fechar o app, abrir com internet e a chamada aparecer no banco uma vez só (teste). Aluno que trocou de turma hoje aparece só na turma nova (teste).

## 16. Comunicados

**Escopo:** escrever comunicado para uma ou mais turmas ou para a escola toda; envio pelo `NotificationSender`; histórico.

**Pronto quando:** comunicado chega (no sender fake) a todos os responsáveis das turmas escolhidas, uma vez por responsável mesmo com dois filhos.

**Decisões do Lucas no plano (16/11/2026):** só dono e admin escrevem; o treinador vê o menu e lê os comunicados enviados (texto, turmas e data), sem responsáveis, telefones nem situação dos envios; se o treinador escreve para as turmas dele fica para a tarefa 33. Comunicado escrito fora das 08:00–21:00 (fuso da escola) fica agendado para as 08:00 e pode ser cancelado até sair. O aviso automático é um modelo fixo aprovado, com o texto inteiro na página do responsável (tarefa 17); enquanto o WhatsApp real não existe, a tela tem "Copiar texto" para o grupo da turma.

**Feito (16/11/2026):** migração `20261118120000_announcements` (revisada e aplicada pelo Lucas; correção dele antes do commit: `announcement_recipients` sem `execute` para o app, só uso interno, e `announcement_recipient_count` como security definer). Tabela `announcements` com título (até 80 letras, uma linha), texto (até 1500, com quebra de linha, sem caractere de controle), turmas (vazio = escola toda), `request_id` contra toque duplo, `send_at` e situação (`scheduled`, `sent`, `cancelled`, cada uma com as datas dela); dono e admin leem tudo, o treinador só os enviados; ninguém do app escreve direto. `notification_log` ganhou `announcement_id` e o tipo `announcement`, sem texto: a trava única (comunicado, responsável, canal) faz o mesmo comunicado chegar uma vez a cada responsável, mesmo com dois filhos na mesma turma ou em turmas diferentes; `notification_failures` (painel do Financeiro) passou a ignorar as linhas de comunicado. Funções: `create_announcement`, `cancel_announcement`, `claim_announcement` (reserva uma vez, com o comunicado travado; cancelar e reservar ao mesmo tempo, só um vale), `finish_announcement_delivery`, `announcement_deliveries` e a prévia `announcement_recipient_count`; horário em `announcement_send_at`, a mesma regra do `nextSendingTime` (shared), com os mesmos casos nos dois lados. Shared (`announcements.ts`): limpeza e limites contados por letra, o aviso aprovado com e sem link (`{turma}` montado por responsável com as turmas dos filhos dele: "a turma Sub-11", "as turmas Sub-11 e Sub-13", "4 turmas", "toda a escola"; `{titulo}` leva a pontuação final, sem ponto duplicado depois de "?" ou "!"), o e-mail com o aviso e o texto completo, o texto de copiar (`*título*` e o texto) e `writeAnnouncements` em `rolePermissions`. API com o token do usuário: `POST /announcements` grava e, no horário, manda na hora pelo `NotificationSender` (quem decide se já pode sair é o relógio do banco: o desta máquina estava 90 s adiantado); `POST /announcements/:id/cancel`; job `send-announcements` (service role, só em `system/`) manda os agendados, nunca fora das 08:00–21:00 mesmo atrasado; `announcementLinkFor` devolve `null` até a tarefa 17. Log só com ids, canais, códigos e contagens. App: `/comunicados` (lista), `/comunicados/novo` (só dono e admin; prévia "Vai para N responsáveis" e confirmação antes de enviar ou agendar) e `/comunicados/[id]` (texto, "Copiar texto" na web e "Compartilhar texto" no celular, envios com quem não recebeu e "Mandar pelo WhatsApp", cancelar o agendado); Comunicados no menu lateral e, no celular, no fim do Início. Telas em `/dev/telas`, conferidas no Chrome em 390 e 1440 (corrigido o nome de quem não recebeu, que virava uma coluna de letras no celular: o botão vai para baixo, como no "quem não recebeu"). Testes: banco (`supabase/tests/announcements.test.ts`, 64: isolamento, papéis, `announcement_recipients` direto com 42501, recusas relendo a linha, toque duplo simultâneo, a trava com dois filhos, reservas simultâneas, cancelar contra reservar, horário, painel do Financeiro, cascata e volume com limite de tempo), shared, API (rota, job às 07:59/08:00/21:30, relógio da API adiantado, log sem dado pessoal) e app. Skills: `design-taste-frontend` só nas regras gerais (feita para sites); a `web-design-guidelines` não carregou (o GitHub recusou a conexão três vezes), então a revisão foi à mão: região viva no aviso de "Texto copiado". **Ficou de fora:** provedor real de WhatsApp e e-mail; o link e a página do responsável (tarefa 17); agendar o `send-announcements` (tarefa 25); editar ou apagar comunicado; anexo ou imagem; treinador escrevendo (tarefa 33); repetir sozinho o envio que falhou; revisão com a `web-design-guidelines` quando a conexão voltar.

**Melhorias no mesmo PR (pedido do Lucas, 16/11/2026), sem mudar o banco:** (1) **envio em segundo plano**: o `POST /announcements` faz a reserva (`claim_announcement`), responde na hora com quantos responsáveis entraram (`recipients`) e continua o envio no mesmo processo, sem a tela esperar; erro desse envio só vai para o log (ids e códigos) e nunca derruba a API; ao desligar, a API espera os envios em andamento; se o processo cair, as linhas `queued` aparecem como "não recebeu" depois de 15 minutos. O detalhe mostra "Enviando para N responsáveis. Pode sair desta tela, o envio continua." enquanto há envio a caminho e atualiza os totais ao ser aberto de novo. Teste: a rota responde com o sender fake ainda preso e, depois de liberado, todos acabam `sent` ou `failed`. (2) **Envio guiado no "não receberam"** (com 2 ou mais): "Mandar para os N que não receberam" abre o `wa.me` do primeiro; ao voltar, "Próximo: {primeiro nome} ({i} de {N})" com "Abrir o próximo" e "Parar"; parado, "Continuar com…"; quem foi aberto fica "Aberto no WhatsApp", só na tela. O painel do Financeiro não mudou. Conferido no Chrome em 390 e 1440 (corrigido: com envio a caminho, a tela dizia "Enviado para 23" e "Enviando para 23" ao mesmo tempo).

## 17. Página do responsável, cor da escola e consentimento LGPD

**Escopo:**
- Link pessoal por responsável, com token seguro e expirável, enviado nas notificações.
- Página web (sem instalar nada): cobranças abertas com Pix copia e cola e QR Code, histórico de pagamentos, presença do filho no mês.
- Em Configurações, o dono escolhe a cor da escola e envia o escudo (opcional). A página do responsável usa o `SchoolThemeProvider` da tarefa 3; sem cor escolhida, usa o azul padrão. Rodapé discreto "feito com FUTFuture".
- Cor da escola muito clara (ex.: amarelo): o texto já fica legível (`pickOnColor`), mas o botão some sobre o fundo branco. Quando o contraste entre `school` e `surface-raised` for menor que 3:1, o botão principal e o cabeçalho ganham borda em `border-strong` (teste com #FACC15).
- No primeiro acesso, aceite dos termos e da política de privacidade, gravado em `consents`.
- Textos de termos e privacidade como rascunho, marcados para revisão de advogado.
- **Link nas mensagens (tarefa 14):** ligar `paymentLinkFor` (`apps/api/src/notifications/paymentLink.ts`) ao link pessoal do responsável. Hoje devolve `null` e as mensagens saem na versão sem link; os templates com `{link}` já estão em `packages/shared/src/notifications.ts`.
- **Comunicados (tarefa 16):** a página mostra os comunicados enviados que chegaram ao responsável (título, turmas, data e o texto completo), e esta tarefa liga o `announcementLinkFor` (`apps/api/src/announcements/announcementLink.ts`) ao link pessoal: o aviso do WhatsApp passa a sair na versão com `{link}` ("Para ler completo, acesse: {link}"). Teste: o link de um responsável não mostra comunicado de turma em que ele não tem filho, nem de outra escola.
- **Consentimento para mensagens (decisão do Lucas na tarefa 14):** antes de ligar o WhatsApp real, cada responsável precisa ter dado consentimento para receber mensagens da escola (exigência da Meta), gravado em `consents`. Sem consentimento, o envio automático não sai e fica só o `wa.me` pelo dono.

**Pronto quando:** um responsável abre o link no celular, aceita os termos e paga (no provedor fake) em menos de 1 minuto. Link de um responsável não mostra nada de outro (teste). Com uma cor de escola clara (ex.: amarelo), o texto do botão continua legível (teste).

**Feito (17/11/2026), em cinco blocos com parada para revisão do Lucas em cada um.** Migrações (revisadas e aplicadas pelo Lucas): `20261119120000_guardian_links` e a correção `20261119130000_guardian_links_service_grants` (o `revoke from public` tinha tirado o execute das funções internas também da service role; o teste do banco pegou), `20261120120000_guardian_page_invoices`, `20261121120000_guardian_page_attendance_announcements`, `20261122120000_school_logos` e `20261123120000_guardian_consents`.
- **Link e acesso:** `guardian_links` só com o sha256 do token (32 bytes aleatórios), um link por mensagem, válido por 30 dias, no máximo 50 por responsável; desativar pela ficha do aluno ou automático ao trocar o telefone. O token vai no fragmento (`/responsavel#<token>`) e no corpo do `POST /guardian-page`, nunca na URL, no log ou no Referer (meta e cabeçalho `no-referrer`, `no-store`); o log de requisições da API inteira passou a ter só método e caminho (sem IP). A rota fica em `apps/api/src/system/guardianPage/` e só chama, com a service role, funções que recebem o token (terceiro uso da service role, registrado no CLAUDE.md e na arquitetura). Errado, vencido, desativado e fora do formato: o mesmo 404. Limite (decisão do Lucas): 30 inválidos em 15 min por IP, token válido nunca barrado por esse limite, e 600 pedidos em 15 min por IP no geral. Ficha do aluno: "Enviar link da página" (wa.me com o texto aprovado) e "Desativar links da página".
- **Cobranças e Pix:** em aberto com selo, valor, vencimento, "Copiar código Pix" (principal só na primeira), o código para copiar à mão sem área de transferência, QR Code (`qrcode-generator` 2.0.4 fixa, aprovada pelo Lucas, desenhado com o `react-native-svg`; visível na web larga, atrás de "Mostrar QR Code" no celular), "Já pagou? Atualizar" e os últimos 12 pagamentos ("Pago" para os dois casos). `paymentLinkFor` ligado (um link por mensagem no `send-reminders`; falha, a mensagem sai sem link); "Cobrar pelo WhatsApp" e "Mandar pelo WhatsApp" do dono com o link.
- **Presença e comunicados:** presença do mês por filho ativo (resumo e o selo de cada chamada) e os 20 comunicados mais recentes que foram para o responsável (pelo `notification_log`); `announcementLinkFor` ligado (com o cliente de quem envia na rota, com a service role no job).
- **Cor e escudo:** Configurações (`/configuracoes`, só o owner, permissão `editSchool`) com cores prontas ou código e a prévia; escudo no bucket privado `school-logos` (PNG, JPEG ou WebP até 1 MB, RLS por escola, `logo_path` só na pasta da própria escola), com endereço assinado de 10 minutos na página. Cor clara (menos de 3:1 com `surface-raised`): borda `border-strong` no botão principal e no topo (teste com o amarelo). Rodapé "feito com FUTFuture".
- **Consentimento:** `consents` (termos e privacidade; WhatsApp), com versão e data, sem IP. A página só mostra os dados depois do aceite na versão atual, e a regra é do banco (`guardian_link_resolve` exige o aceite). WhatsApp opcional e separado no primeiro acesso, e "Receber pelo WhatsApp" / "Parar de receber" depois. Sem consentimento, o WhatsApp automático fica `skipped` (o e-mail segue, decisão do Lucas) e os painéis separam "ainda não autorizaram" das falhas, com o envio guiado do link da página. Componente novo `CheckboxRow` (aprovado). Textos em rascunho para o advogado, com o selo "Texto provisório".

Testes: banco (`guardian-links`, `guardian-page-invoices`, `guardian-page-attendance-announcements`, `school-logos`, `guardian-consents` e `guardian-consents-sending`, mais os das tarefas 14 e 16 com o consentimento dado antes de esperar o WhatsApp), shared, API (rota, limite, log sem token, consentimento) e app. Skills: `design-taste-frontend` só nas regras gerais (feita para sites); `web-design-guidelines` em todas as telas da tarefa no fim do bloco 5 (nos blocos 1 a 4 o GitHub recusou a conexão e a revisão foi à mão): corrigidos o botão genérico "Continuar" (virou "Aceitar e continuar"), o estado de hover da caixa de marcar e o campo do código da cor sem autocompletar nem corretor. Conferência em 390 e 1440 feita pelo Lucas em cada bloco.

**Ficou de fora:** provedor real de Pix e de WhatsApp (tarefas 12 e 13); revisão do advogado (lista "Fora do código"); `aria-expanded` nos textos dos termos que abrem na página (o `TextLink` não repassa o estado); `name`, `autocomplete` e foco no primeiro erro nos campos, `Link` no lugar de botão e o limite por instância atrás de proxy (já anotados na tarefa 25); reduzir a imagem do escudo no aparelho; mostrar a sequência de presença na página dos pais.

## 18. Onboarding completo em 3 passos

**Escopo:** partir dos "primeiros passos" do início vazio (tarefa 20) e juntar as peças num fluxo guiado: (1) nome e telefone da escola, (2) importar ou adicionar alunos, (3) definir a mensalidade padrão e o dia de vencimento. Ao final, mostrar "suas cobranças de [mês] estão prontas" com a lista. Tudo pulável; nada bloqueia o uso do resto do app.

**Pronto quando:** uma pessoa que nunca viu o app sai do cadastro com alunos e cobranças geradas em menos de 10 minutos.

## 19. Testes E2E do fluxo principal

**Escopo:** Playwright na versão web: criar conta → criar escola → importar planilha de exemplo → definir mensalidade → gerar cobranças → responsável paga pelo link (provedor fake) → painel mostra recebido.

**Pronto quando:** o teste roda no CI e passa.

## 20. Acabamento visual da direção A

**Direção escolhida:** A · Placar (04/11/2026). Regras em `docs/design-direcao-a.md`. A base (tema, moldura, componentes) entra antes, na tarefa 22; esta tarefa fecha as telas que dependem de dados das tarefas 7, 8 e 15.

**Escopo:**
- **Primeiro, os ajustes vistos nos prints da tarefa 22 (05/11):**
  1. "Catálogo de componentes" some do início quando o modo demonstração estiver ligado; continua acessível pelo endereço `/dev/componentes` em desenvolvimento.
  2. Na web larga, a barra fixa do rodapé ("Salvar chamada" e as outras ações fixas) alinha com a coluna do conteúdo da tela, não começa embaixo do menu lateral.
  3. Títulos das telas e a saudação do início em Inter 700, como no desenho ("Bom dia, Lucas" usa Inter). A Barlow Condensed fica para os números grandes (placar, cartões de resumo, horários dos treinos, sequências) e para o nome da turma no topo da chamada no celular.
  4. Tabelas: coluna em que nenhuma linha tem valor some ("Outras turmas" e "Situação", quando vazias).
  5. Uma busca só na tela de Alunos: sai o campo "Buscar aluno" da tela; a busca do topo é a busca geral (aluno, turma e nome do responsável, como em `docs/design-direcao-a.md`). Os chips de turma continuam filtrando a lista.
  6. Na web larga, o cartão "Atalhos" sai do início (o menu lateral já faz isso); no celular, a barra inferior faz o papel dele.
- Início completo do dono como no canvas, com dados reais das tarefas 7, 8, 15 e 23:
  - os quatro cartões de resumo do desenho, inclusive os dois de dinheiro ("Recebido em {mês}" com pagos e pendentes, e "Atrasados" com "Cobrar pelo WhatsApp"). O financeiro só existe na tarefa 10, então os cartões de dinheiro leem de uma interface `FinanceSummary` com duas fontes: (a) **modo demonstração**, com valores fictícios (entra nesta tarefa, ver abaixo), e (b) a fonte real, que a tarefa 10 vai ligar. Sem modo demonstração e sem financeiro, os dois cartões não aparecem e no lugar entram "Chamadas de hoje" (feitas de quantas, com barra) e "Sumidos dos treinos". Teste para os três casos;
  - "Alunos ativos" (com quantos entraram no mês) e "Presença da semana" (barras por dia, de segunda a domingo);
  - treinos de hoje (com o andamento da chamada e "Continuar" no que está acontecendo), sumidos dos treinos com "Mandar mensagem aos pais" e maiores sequências.
  - subtítulo do topo com o resumo do dia, como no desenho ("3 treinos hoje. A chamada do Sub-9 já começou."; sem treino hoje: "Nenhum treino hoje."), no lugar do nome da escola (que já está no cartão do menu).
- **Financeiro fictício (modo demonstração):** com `EXPO_PUBLIC_DEMO_MODE=true` no `.env` de desenvolvimento, a fonte de demonstração do `FinanceSummary` (tarefa 20) devolve valores fictícios coerentes com a escola: mensalidade de exemplo (ex.: R$ 150,00) vezes os alunos ativos, cerca de 80% pagos, alguns pendentes e 3 a 5 atrasados, usando nomes de alunos ativos da escola de dev (todos fictícios). "Cobrar pelo WhatsApp" abre o `wa.me` com a mensagem de cobrança aprovada pelo Lucas, em `shared` (a tarefa 14 vai reaproveitar): "Oi, {primeiro nome do responsável}! Aqui é da {escola}. A mensalidade de {mês} do(a) {primeiro nome do aluno} venceu no dia {dia}, no valor de {valor}. Se já pagou, pode desconsiderar. Qualquer dúvida, é só falar." (sem "do(a)": usar "de {nome}" quando o gênero não for conhecido). Um selo discreto "Demonstração" no cartão, para ninguém confundir com dado real. Os valores ficam num arquivo só, com "demo" no nome, e nenhum valor vai para o banco.
- No menu, Financeiro e Comunicados aparecem com "Em breve" (no modo demonstração, Financeiro também, com os cartões do início como prévia).
- Início vazio com "primeiros passos" (criar a primeira turma, importar a planilha de alunos, fazer a primeira chamada), com barra de progresso; some quando os três estiverem feitos.
- "Sumidos dos treinos" e "Maiores sequências" no início usam as regras da tarefa 23.
- Busca "Buscar aluno ou turma" (Ctrl K na web), como em `docs/design-direcao-a.md`. No celular, o campo fica no topo do início e abre a busca em tela cheia.
- Chamada no celular como no canvas (placar no topo, selo Presente/Faltou, sequência em laranja, "Salvar chamada" fixo).
- Estados vazios com ícone e frase do que fazer; carregamento com esqueleto.
- Registrar em `docs/arquitetura.md` a decisão já tomada em 05/11: a web continua no Expo.
- Por último, se sobrar tempo antes da demo: nos formulários do celular (nova turma, editar turma, novo aluno, tela do aluno), a ação principal fixa no rodapé, como ficou de fora na tarefa 22.

**Pronto quando:** as telas batem com o canvas no computador e no celular; contraste continua 4,5:1 ou mais; nada fica lento num Android simples; "reduzir movimento" desliga os loops.

**Feito (06/11/2026), falta a conferência visual do Lucas:** os seis ajustes (catálogo some no modo demonstração; rodapé fixo alinhado com a coluna; títulos e saudação em Inter 700 com o token novo `title-xl`; coluna vazia some das tabelas; uma busca só em Alunos; sem cartão "Atalhos"). Início com os quatro cartões: alunos ativos com os novos do mês, presença da semana por dia e, pela `FinanceSummary`, recebido do mês e atrasados (fonte de demonstração em `apps/app/src/finance/demoFinance.ts`, ligada por `EXPO_PUBLIC_DEMO_MODE`, com o selo "Demonstração"; atrasados pelo vencimento mais recente que já passou, dia 10); sem financeiro, "Chamadas de hoje" e "Sumidos dos treinos"; o coach nunca vê dinheiro. Treinos de hoje com "Agora" (ponto pulsando), placar e o botão da chamada; sumidos e "Cobrar pelo WhatsApp" abrem uma lista com a mensagem pronta por responsável e marcam "Aberto no WhatsApp" enquanto ela está aberta (o telefone só é lido quando a lista abre); maiores sequências; subtítulo com o resumo do dia; primeiros passos com barra de progresso. Busca geral (aluno, turma e responsável, Ctrl K na web, tela cheia `/busca` no celular). `EmptyState` e `Skeleton` nas listas e no início; componentes `Tag` e `TextLink`. Decisão da web no Expo registrada em `docs/arquitetura.md`. Limite de 30 s por teste no app (as telas inteiras estouravam 5 s com a suíte toda). **Depois do teste manual (06/11):** balões e painéis numa camada acima de toda a tela (busca, avisos, cartão da escola, listas do WhatsApp), com área segura no celular; busca pelo começo das palavras (alunos pelo nome, turmas, depois pelo responsável); "R$" sem quebra; "Filtrar por nome" em Alunos e na turma; data do início igual na web e no celular; no celular, cartões de resumo em carrossel, dias com uma letra e título dos cartões de dinheiro sempre visível; `/dev/telas` para conferir o layout. **Ficou de fora:** a ação principal fixa no rodapé dos formulários do celular (pede reestruturar `ClassGroupForm` e `StudentForm`); campo e professor do treino ("Campo 1 · Prof. Rafael") e o nome do dono na saudação, que o cadastro não guarda; o botão do treino acontecendo diz "Fazer chamada" antes de salvar e "Continuar" depois (a chamada é salva de uma vez, não fica pela metade).

## 21. Link direto e recarregar a página mantêm a tela

**Problema (visto na tarefa 6):** na web, abrir um link direto para uma tela interna (ex.: `/turmas`) ou recarregar a página leva sempre para `/inicio`. O app decide o destino só pela porta de entrada (`/`) e perde o endereço pedido.

**Escopo:** guardar o endereço pedido enquanto o app confere a sessão e a escola, e ir para ele quando a pessoa tiver acesso; sem acesso, seguir a regra atual (entrar, onboarding ou início). Teste para: recarregar em `/turmas` logado com escola; link para `/turmas` sem sessão (entra e volta para `/turmas`); link para tela que não existe.

**Pronto quando:** recarregar qualquer tela interna na web mantém a pessoa nela.

**Junto, ajuste pequeno visto na tarefa 20:** na tela do aluno, a seta de voltar aparece sozinha e desalinhada acima do título; ela ganha o rótulo da tela de origem (ex.: "Alunos"), como nas outras telas internas.

**Feito (06/11/2026):** enquanto o app confere a sessão e a escola, as telas da escola ficam reconhecidas pelo roteador (o layout delas não desenha nada antes da hora) e a raiz anota o endereço pedido, com a query (ex.: `/alunos?turma=...`), em `apps/app/src/lib/pendingHref.ts`, só em memória. Com acesso, a pessoa fica na tela (recarregar) ou a porta de entrada leva para ela (link sem sessão: entra e volta). Sem escola, segue para o onboarding e o endereço é esquecido; sair da conta também esquece. Endereço que não existe nem é anotado: vai para o início. Na tela do aluno, o voltar ganhou o rótulo "Alunos" na mesma linha. Testes em `navigation.test.tsx` (recarregar em `/turmas` e `/turmas/[id]`, query, link sem sessão, tela que não existe, sem escola, sair) e `alunos.test.tsx`. **Ficou de fora:** o rótulo é sempre "Alunos", mesmo quando a tela do aluno abre pela turma ou pela busca (o voltar continua levando à tela anterior).

## 22. Fundação visual da direção A

**Objetivo:** toda tela nova (alunos, importação, chamada) já nascer com a cara da direção A, sem retrabalho depois. Regras e valores em `docs/design-direcao-a.md`.

**Escopo:**
- Tokens novos em `design/tokens.json` (cores de moldura, sombras, durações de movimento) e tema regenerado; teste do tema contra o JSON continua valendo.
- Moldura da web: menu lateral fixo em `frame` com os itens (Início, Chamada, Turmas, Alunos, Financeiro, Comunicados; os que não existem ficam desabilitados com "Em breve"), cartão da escola no rodapé do menu, topo em `frame` com as linhas de campo no fundo. Abaixo de 768 px, navegação inferior.
- **Celular com cara de app:** barra de navegação inferior fixa (Início, Chamada, Turmas, Alunos) com ícone e rótulo, item ativo em `brand`; topo em `frame` em todas as telas internas. A mesma barra aparece na web abaixo de 768 px.
- **Ordem de execução para a demo de segunda:** (1) tokens e componentes revistos; (2) moldura da web e do celular; (3) telas existentes passando para a moldura (início, turmas, tela da turma, alunos, tela do aluno, importação, chamada, login). Um PR, com commits nessa ordem, para dar para parar em qualquer ponto com algo apresentável.
- Moldura do celular: topo em `frame` com voltar e título (substitui a TopBar clara nas telas internas), conteúdo em `surface`, ação principal fixa no rodapé.
- Componentes revistos: `Card` com sombra e elevação no hover; `Button` com encolher ao toque, anel no hover e a variante sobre `frame`; `ListRow` com hover; selos com animação de entrada; tudo respeitando "reduzir movimento".
- Telas existentes (início, turmas, nova turma, editar turma, login) passam para a moldura nova. O início ainda mostra só os atalhos; o painel completo é da tarefa 20.
- Catálogo `/dev/componentes` atualizado com as variantes novas.
- Anel de foco só para teclado: hoje, na web, ele aparece também depois de um clique com o mouse (visto na tarefa 6, com borda dupla no chip). Mostrar o anel só quando o foco vier do teclado (equivalente ao `:focus-visible`), com teste.
- `docs/design-system.md` atualizado: a regra "sem sombras" sai; aponta para `docs/design-direcao-a.md`.

**Pronto quando:** na web em tela larga, o app tem menu lateral e topo como no canvas; no celular, topo escuro e ação fixa no rodapé; contraste 4,5:1 ou mais em tudo; testes de componente cobrem os estados novos.

**Feito (05/11/2026):** tokens de moldura, sombras e movimento; `Card`, `Button` (variantes sobre o frame), `ListRow` e selos revistos, sempre com "reduzir movimento"; anel de foco só pelo teclado; menu lateral com cartão da escola (sair pelo cartão) e barra inferior nas telas raiz; `FrameHeader` em todas as telas, com busca (só visual) e sininho com balão; listas de alunos e turmas em colunas na web larga (sem "Responsável" para o coach); telas de entrada no `AuthFrame`; `TopBar` removida. **Ficou de fora:** o botão de salvar dos formulários (nova/editar turma, novo aluno, aluno) continua no fim do formulário, não fixo no rodapé do celular (o estado do envio vive dentro do `ClassGroupForm`/`StudentForm`; mover pede reestruturar os dois); a saudação não tem o nome do dono (o cadastro não guarda nome); link direto ainda cai no início (tarefa 21).

## 23. Sequência de presença e "sumidos dos treinos"

**Objetivo:** os dois recursos que mais prendem o dono e o pai, usando só a chamada (tarefa 15). É o que aparece no desenho da direção A (sequência na chamada, "maiores sequências" e "sumidos" no início).

**Escopo:**
- Funções puras em `packages/shared`, com testes. Entrada: a lista de presenças do aluno (dia, turma, status), em ordem; nada de banco.
  - `attendanceStreak` (sequência atual e maior sequência): treinos seguidos com presença. Falta comum zera. Falta justificada não quebra nem soma. Treino cancelado não tem chamada (tarefa 15), então não entra.
  - **Conta só treino com chamada:** treino sem chamada salva não existe no banco e não quebra a sequência (a escola que esquece a chamada não pune o aluno).
  - **O aluno, não a turma:** a sequência é da criança e atravessa as turmas dela. Aluno em duas turmas soma os treinos das duas, em ordem de dia (e de horário no mesmo dia). Quem troca de turma continua a sequência.
  - Aluno novo começa do zero na primeira chamada; os treinos de antes da matrícula não contam.
  - `missingStudents`: alunos com matrícula aberta que faltaram (falta comum, não justificada) às 2 últimas chamadas feitas de cada turma em que estão (número configurável depois). Aluno inativo nunca aparece.
- **De onde vêm os dados:** uma leitura com o token do usuário que traz, para os alunos de uma turma (ou da escola), só id do aluno, dia, turma e status das presenças. Se a leitura ficar pesada, uma função no banco que já devolve o necessário; medir com os dados do seed e das importações de teste.
- Na chamada: "N treinos seguidos" em laranja ao lado do aluno, no espaço já reservado (só com N ≥ 1). O número é o de antes da chamada de hoje (não muda enquanto se marca).
- Na tela do aluno: sequência atual e maior sequência.
- **Lista "Sumidos dos treinos"**, por enquanto um cartão no início (o lugar definitivo vem na tarefa 20): nome do aluno, turma e há quantos treinos falta. Para owner e admin, o botão "Mandar mensagem" abre o WhatsApp do próprio dono com a mensagem pronta para o responsável (link `wa.me` com o telefone e o texto), sem provedor e sem custo. O coach vê a lista sem o botão (ele não lê telefones).
- **Texto da mensagem** em `shared`, aprovado pelo Lucas: "Oi, {primeiro nome do responsável}! Aqui é da {escola}. Sentimos falta de {primeiro nome do aluno} nos últimos treinos. Está tudo bem? Se precisar de alguma coisa, é só falar." Sem o nome da turma (categoria muda com a idade e a mensagem fica mais simples).
- Meta, ranking da turma, lembrete ao treinador e prêmios ficam para a fase 2.

**Pronto quando:** testes cobrem falta justificada, treino sem chamada, aluno novo no meio do mês, aluno em duas turmas e troca de turma; um aluno inativo não aparece em "sumidos"; a mensagem do `wa.me` abre com o telefone e o texto certos no celular e na web.

## 24. ⚠️ Equipe: convidar treinador e administrador

**Objetivo:** nas escolinhas, quem faz a chamada é o professor (visto nas conversas). Sem convite, só o dono consegue usar a chamada.

**Escopo:**
- Tela "Equipe" (só para o owner): lista de membros com papel; convidar por link (o dono manda o link pelo WhatsApp); escolher o papel (treinador ou administrador); remover e trocar papel (a proteção do último dono continua valendo).
- Convite com token seguro, de uso único e com validade; quem abre o link cria a conta (ou entra) e vira membro da escola com o papel do convite.
- Migração `school_invites` com RLS e testes de isolamento; aceitar convite por função no banco (`security definer`) com as mesmas travas do `create_school`.
- Treinador vê turmas, alunos e chamada; não vê financeiro (regras da tabela de papéis em `docs/arquitetura.md`).
- Esconder do coach os botões de ações que ele não pode fazer (hoje aparecem para todos e a API ou o banco recusam): "Novo aluno", "Importar planilha", editar aluno e turma, arquivar.
- **Treinador não lê dados pessoais da criança.** Desde a tarefa 7 o coach já não lê `guardians`, mas lê a tabela `students` inteira pela API, inclusive CPF (`document`) e data de nascimento (a tela não mostra, mas uma chamada direta mostra). Antes do primeiro treinador entrar: tirar essas colunas do alcance do coach (por exemplo, uma view só com o necessário para a chamada ou uma tabela separada com acesso de owner e admin), com teste.

- **Texto do convite** em `shared`, aprovado pelo Lucas: "Oi! A {escola} convidou você para a equipe no FUTFuture, na função de {treinador|administrador}. Para entrar, abra o link: {link} (vale até {dd/mm})." Papel em minúsculas; a data é a validade real do convite, no fuso `America/Sao_Paulo`.
- Depois de aceitar, a tela do convite troca o endereço com `router.replace`: o token sai do endereço e do histórico.
- **Limitação conhecida:** o endereço do convite fica só na memória do app (nunca em storage). Quem cria a conta e confirma o e-mail em outra aba perde o convite; a tela "confirme seu e-mail" avisa (texto aprovado pelo Lucas): "Se fechar esta tela antes de confirmar, abra o link do convite de novo."

**Pronto quando:** um treinador convidado entra pelo link e faz a chamada; convite usado, vencido ou de outra escola é recusado (teste); treinador não lê cobranças, nem CPF ou data de nascimento de aluno (teste).

## 25. Ambiente de produção: publicar app, site e API

**Objetivo:** a escolinha piloto usar o FUTFuture de verdade, fora do computador do Lucas.

**Escopo:**
- Projeto Supabase de produção, separado do de dev, com as mesmas migrações; backups ligados.
- Hospedagem da API (decidir: Render, Railway ou Fly.io) e do site (versão web do app).
- Domínio próprio: site, API e e-mails (Resend verificado; confirmação de e-mail ligada).
- Builds do app: Android (teste interno no Google Play) e iPhone (TestFlight), com EAS.
- Variáveis de produção fora do Git; CI publicando a partir da `main`.
- **Agendar os jobs da tarefa 9** (`generate-monthly-invoices` às 03:00 e `mark-overdue` às 00:30, America/Sao_Paulo, com `--all`) e o `send-reminders` da tarefa 14 (às 09:00, depois do `mark-overdue`), com alerta quando uma escola falhar (o job sai com código 1). Hoje rodam à mão.
- **Testes do app instáveis com a suíte inteira (visto na tarefa 24):** passam sozinhos e às vezes falham rodando todos juntos (`pnpm test`). Na tarefa 30, numa rodada, estouraram o tempo `importar.test.tsx`, `chamada.test.tsx`, `landing.test.tsx` (chamada do hero) e o catálogo em `navigation.test.tsx`, todos verdes sozinhos e na rodada seguinte. Já falharam: `opening.test.tsx` › "abertura na tela › a primeira abertura da sessão é a completa (~3 s)" e `chamada.test.tsx` › "Conexão ruim › sair da conta limpa a fila e as listas guardadas". Na tarefa 9 (12/11), numa rodada da suíte inteira, estouraram o tempo `devTelas.test.tsx` (129,9 s no arquivo) e `DayPicker.test.tsx` (93,1 s no arquivo); sozinhos, os dois passam (12 testes). **Resolvido na tarefa 9 (13/11/2026).** Causa: falta de memória, não relógio falso. Sem `maxWorkers`, o Jest abria 11 workers (12 núcleos menos 1); cada um carrega o roteador e as telas e cresce até 600 a 880 MB, somando uns 8 GB de memória privada numa máquina de 7,8 GB que já tinha uns 5 GB ocupados (Cursor, Claude, Chrome). A RAM livre caía para 1 a 5 MB, o Windows mandava os workers para o disco (a memória em uso dos processos `node` despencava de 2,2 GB para 150 a 300 MB com eles ainda rodando) e cada teste ficava até 10 vezes mais lento. Estourava quem estivesse rodando nessa hora: em geral os arquivos do fim da fila (`devTelas`, `DayPicker`) e os testes que mais gastam processador (a abertura com relógio falso leva 6 a 7 s sozinha). A mesma suíte levou 76 s numa rodada e 191 s na seguinte, sem mudar nada. Correção: `"maxWorkers": "50%"` no `jest` de `apps/app/package.json` (na configuração, para valer no Windows e no CI); o limite de 30 s continua o mesmo. Depois da correção, duas rodadas seguidas da suíte do app: 59,4 s e 61,0 s, 516 testes verdes, `devTelas` (8 e 12 s no arquivo), `DayPicker` (4 s) e `opening` (14 s) passando nas duas.
- **Link do convite da equipe no celular (tarefa 24):** hoje, no app nativo, o link usa o endereço de desenvolvimento do Expo (`Linking.createURL`). Antes de produção, ele precisa usar o domínio definitivo do site (que abre a tela `/convite/{token}` na web ou no app instalado).
- **Acessibilidade do app inteiro (visto na tarefa 30, revisão com a Web Design Guidelines):** (1) o que leva a outra tela (linhas de lista, `DataRow`, `ListRow`, blocos da grade da semana) navega por botão, nunca por `Link`; na web não dá para abrir em outra aba com Ctrl+clique ou clique do meio. Trocar pelo `Link` do Expo Router em todo o app, de uma vez, para não ficar metade de cada jeito. (2) Abas (`TabBar` e as abas de dia da grade da semana) sem as setas do teclado: o Tab passa por cada aba. Implementar setas (esquerda e direita, Home e End) com foco só na aba escolhida, nas duas. (3) Visto na tarefa 32: o `TextField` não repassa `name` para o campo na web (a Web Design Guidelines pede `name` e `autocomplete` em todo campo); nenhum formulário foca o primeiro erro ao salvar nem avisa antes de sair com alteração não salva.
- **Mês e filtros do Financeiro fora do endereço (visto na tarefa 10, revisão com a Web Design Guidelines):** o mês escolhido e os filtros de situação e de turma ficam só na memória da tela (`FinanceView`). Voltar do detalhe da cobrança mantém tudo, mas recarregar a página, abrir o link em outra aba ou mandar o endereço para alguém volta para o mês atual sem filtro. Levar mês, situação e turma para a query (ex.: `/financeiro?mes=2026-10&situacao=atrasadas&turma=...`), lida e escrita pela tela, no padrão da tarefa 21 (que já guarda a query ao recarregar).
- **Limite de tentativas da página do responsável (tarefa 17):** o limite é por IP e em memória (`apps/api/src/system/guardianPage/rateLimit.ts`). Atrás de proxy, ligar o `trustProxy` do Fastify (senão todos os pais dividem o IP do proxy e o limite geral de 600 vira de todos); com mais de uma instância da API, cada uma conta o seu.
- **`GUARDIAN_PAGE_URL` de produção (tarefa 17):** o endereço da página do responsável no domínio definitivo (https).
- Monitoramento de erros no app e na API (ex.: Sentry), sem enviar dados pessoais.
- Página de status simples ou alerta para o Lucas quando a API cair.
- **Modo demonstração desligado:** o build de produção falha se `EXPO_PUBLIC_DEMO_MODE` estiver ligado (teste); nenhuma rota `/dev` (catálogo de componentes, `/dev/telas`) existe no build de produção (teste); os scripts de `supabase/demo/` nunca rodam em produção.
- **Desempenho com escola grande:** antes do primeiro piloto, medir as leituras principais (lista de alunos, tela da turma, lista da chamada, início com sumidos, importação) com um volume de escola grande (ex.: 300 alunos e 2 anos de chamadas) e com as estatísticas do banco atualizadas. Na tarefa 23, juntar tabelas com RLS fez o tempo crescer ao quadrado; qualquer leitura acima de 1 s ganha a mesma correção (cada tabela lida uma vez, filtrada pela escola).

**Pronto quando:** um dono instala o app pelo link de teste, cria a escola e faz uma chamada no ambiente de produção; um erro forçado aparece no monitoramento sem telefone, nome de criança ou CPF.

- **Pendência de texto (tarefa 10):** na exportação, aba Cobranças, a cobrança paga mostra "Pago por fora" em Situação e em Forma. Trocar para Situação "Pago" e Forma "Por fora" ou "Pelo app", com o teste ajustado.

## 26. Termos de uso e privacidade no cadastro do dono

**Objetivo:** a escola é a controladora dos dados dos alunos e o FUTFuture é o operador (LGPD). O dono precisa aceitar os termos e o contrato de tratamento de dados ao criar a conta.

**Escopo:**
- Caixa de aceite no cadastro ("Li e aceito os termos de uso e a política de privacidade") com links; gravar versão e data do aceite.
- Páginas públicas de termos e privacidade (rascunho marcado para revisão de advogado).
- Quem já tem conta aceita na próxima entrada.

**Pronto quando:** não dá para criar conta sem aceitar; o aceite fica gravado com versão e data (teste).

## 27. Typecheck local que não depende de arquivo gerado

**Problema (visto nas tarefas 7 e 8):** o `pnpm typecheck` local usa os tipos de rota do Expo Router gerados em `apps/app/.expo/types/router.d.ts` (fora do Git). Esse arquivo é regravado por qualquer servidor Expo aberto e pelos testes do app, às vezes com rotas erradas (`/alunos/index` em vez de `/alunos`). Resultado: o typecheck local fica vermelho dependendo da ordem dos comandos, e no CI passa.

**Escopo:** fazer o typecheck dar o mesmo resultado sempre, no computador e no CI, rodando antes ou depois dos testes e com ou sem servidor Expo aberto. Investigar a causa (configuração do jest-expo, geração dos tipos) e escolher a correção mais simples; se precisar de mudança grande, parar e perguntar. No CI, rodar o typecheck também depois dos testes, para pegar a regressão.

**Pronto quando:** `pnpm test && pnpm typecheck` e `pnpm typecheck && pnpm test` passam no Windows e no CI.

## 28. Dados de demonstração: um mês de chamadas (só desenvolvimento)

**Objetivo:** mostrar aos donos, na demo de segunda (9/11), o início com histórico de verdade: sequências longas, 2 ou 3 sumidos, presença da semana cheia e "N novos este mês" realista. (O financeiro fictício entrou na tarefa 20.)

**Escopo:**
- **Um script SQL, rodado à mão pelo Lucas no SQL Editor do projeto de dev**, em `supabase/demo/demo-seed.sql` (fora de `supabase/migrations`, nunca aplicado pela CLI). SQL puro: sem biblioteca nova e sem chave secreta em script. Recebe o id da escola de demonstração numa variável no topo do arquivo e recusa rodar sem ela.
- **O que gera, para os alunos e turmas que já existem nessa escola:**
  - 6 semanas de treinos (`sessions`) nos dias de cada turma, **até ontem** (a chamada de hoje fica para fazer ao vivo na demo), com uns poucos cancelados por chuva;
  - chamadas com presença variando pela semana (85% a 95%), sequências longas para alguns alunos (ex.: 15 ou mais treinos), faltas justificadas esparsas e 2 ou 3 alunos com falta comum nas 2 últimas chamadas de todas as suas turmas (os sumidos);
  - datas de início das matrículas antes do primeiro treino gerado;
  - `students.created_at` espalhado pelos últimos meses, com só 3 a 5 alunos no mês atual (para o cartão não dizer "99 novos este mês").
- **Regras do banco contornadas só aqui, de propósito:** os gatilhos recusam chamada com mais de 7 dias. O script desliga os gatilhos só durante a carga, dentro de uma transação (`session_replication_role` ou `disable trigger`, o que funcionar no Supabase), e liga de novo no fim, mesmo se der erro. Única exceção registrada a essa regra, e nunca em produção.
- **Para desfazer:** `supabase/demo/demo-clear.sql` apaga só o que o seed criou. Sem mudar o esquema, o seed marca o que cria de um jeito que dado real não tem (ex.: `marked_by` nulo nas chamadas e uma lista dos ids dos treinos gerados numa tabela temporária ou numa linha de comentário no `cancel_reason`, o que for mais seguro) e devolve `created_at` e `start_date` ao valor original.
- `supabase/demo/README.md` com o passo a passo para o Lucas: onde achar o id da escola, colar no SQL Editor, rodar, conferir e desfazer.

**Pronto quando:** com o seed rodado, o início na web mostra sequências longas, os sumidos, a presença da semana cheia e poucos "novos este mês"; o `demo-clear.sql` desfaz tudo o que o seed fez e nada mais; o script recusa rodar sem o id da escola.

**Feita (06/11/2026), rodada no dev e conferida no início pelo Lucas:** `supabase/demo/demo-seed.sql` e `demo-clear.sql`, cada um num bloco `do` só (uma transação), com passo a passo em `supabase/demo/README.md`. O registro do que o seed fez fica no schema `demo_seed` (tabelas `log` e `summary`, fora da API), que o clear lê e apaga: tabela temporária não sobrevive entre duas execuções do SQL Editor. Gatilhos desligados só os dois da janela de 7 dias (`sessions_check` e `attendance_check`), com `alter table ... disable trigger`; FKs e checks continuam valendo. Treino que já existia sem chamada (só aberto na tela) é preenchido e não recriado; o clear apaga só as chamadas dele. Os papéis olham também as chamadas reais da janela (sumido só quem não veio nem justificou nas reais entre as 2 últimas de cada turma; sequência só quem estava presente em todas as reais), e o resumo no fim lista os sumidos e as 5 maiores sequências calculados pela regra do app. **Ficou de fora:** na segunda, o cartão "Presença da semana" mostra só a chamada feita ao vivo (conta de segunda a domingo e o seed vai até ontem; decisão do Lucas); sequência de 15 ou mais só para quem treina 3 vezes por semana ou está em 2 turmas; sem teste automático (o script roda como `postgres` no SQL Editor e os testes de banco usam token de usuário).

## 29. Landing page pública (web)

**Prioridade:** pronta antes da demo de segunda (9/11), logo depois da tarefa 21.

**Objetivo:** quem chega ao FUTFuture pela web vê uma página que vende o produto, não um formulário de login. "Entrar" leva ao app.

**Referência:** o desenho aprovado está em `docs/design/landing/` (`landing-computador.png`, `landing-celular.png`, a página estática `landing-estatica.html` para abrir no navegador e o fonte do canvas `landing.dc.html`, que tem os textos e as interações). Siga o desenho e preserve o que está nele; não é para redesenhar.

**Escopo:**
- **Abertura animada antes da landing** (pedido do Lucas): referência em `docs/design/landing/abertura-estatica.html` (abra no navegador; "Ver de novo" recarrega), `abertura.dc.html` e os PNGs `abertura-1-icones.png` e `abertura-2-final.png`. Linhas do campo se desenhando, ícones de esporte (bola, troféu, camisa, cronômetro, cone) entrando em volta e se juntando no centro, o selo "10" com um anel, "FUTFuture" letra por letra, "Sua escolinha em boas mãos." e uma barra curta. Regras para não atrapalhar quem chega:
  - **aparece toda vez que a página ou o app é aberto** (decisão do Lucas, 06/11): na web, ao abrir ou recarregar o site, logado ou não; no app instalado (Android e iPhone), toda vez que o app abre, logo depois da tela de abertura nativa do sistema;
  - roda **enquanto o app carrega** (sessão, escola, primeiros dados), em paralelo, e não depois: se o carregamento terminar antes, a animação termina no tempo dela; se demorar mais, a marca fica parada com a barra até terminar;
  - duração: versão completa (~3 s) na primeira abertura da sessão; nas aberturas seguintes da mesma sessão (ex.: recarregar a página), versão curta (~1,2 s: selo, nome e frase, sem os ícones);
  - clique, toque ou qualquer tecla pula a abertura;
  - com "reduzir movimento", não anima: mostra a marca parada só enquanto carrega;
  - não aparece ao navegar entre telas dentro do app, só na abertura;
  - só CSS e componentes do projeto, sem biblioteca de animação; leitor de tela ouve "FUTFuture. Sua escolinha em boas mãos." uma vez.
- Rota pública só na web, para quem não está logado: o endereço principal (`/`) mostra a landing; logado, segue a regra de hoje (início ou onboarding). No app instalado (Android e iPhone), a landing não aparece: sem sessão, vai direto para "Entrar".
- Seções do desenho, nesta ordem: cabeçalho fixo (logo, links para as seções, "Entrar" e "Quero ser piloto"; no celular, só logo e "Entrar"), hero com a chamada interativa (o visitante toca nos alunos e o placar muda), faixa de modalidades em movimento, o problema, como funciona (3 passos e os números do produto), recursos em mosaico (Pix Automático e página dos pais com "Em breve"), "cada um vê só o que precisa" com abas, confiança (privacidade, dados exportáveis, funciona sem sinal), programa de escolinhas fundadoras com "Chamar no WhatsApp", perguntas frequentes que abrem e fecham, rodapé sem "Entrar".
- **Posicionamento (decisão do Lucas, 06/11):** gestão para escolinhas esportivas, com foco atual em futebol infantil. Nada de cidade ou região (sem Taubaté, sem Vale do Paraíba), nada de academia, sem a seção do fundador. Nenhum número inventado (escolas atendidas, depoimentos): só fatos do produto.
- "Chamar no WhatsApp": número em `EXPO_PUBLIC_CONTACT_WHATSAPP` no `.env` (vazio: o botão leva para "Quero ser piloto" com o e-mail de contato, ou fica oculto; decida e registre). "Entrar" leva para `/entrar`.
- Feita com o tema e os componentes do projeto (tokens da direção A), sem cor ou tamanho escritos na mão. Movimento curto e respeitando "reduzir movimento". Sem biblioteca nova.
- Título e descrição da página para buscadores e para o link compartilhado no WhatsApp (título, descrição, imagem de prévia).
- **Ferramentas obrigatórias:** seguir `docs/ferramentas-design.md` (Taste Skill, Web Design Guidelines, Awesome Design, Image to Code), conferindo antes se estão disponíveis.

**Pronto quando:** sem login, a web abre na landing; com login, no início; no app instalado, direto no "Entrar". A página bate com as imagens de referência em 1440 e 390 px, sem rolagem horizontal; a chamada do hero, as abas e as perguntas funcionam com mouse, toque e teclado; "reduzir movimento" desliga as animações; a revisão da Web Design Guidelines foi feita e registrada no PR.

**Feita (06/11/2026), conferida em 1440 e 390 px no navegador:**
- **Landing (`src/landing/`):** em `/`, só na web e sem login; logado, a regra continua a de antes; no app instalado, vai direto para "Entrar". Segue as seções e os textos de `landing.dc.html`.
- **Comportamentos da landing:**
  - Chamada do hero: um toque muda o placar, o selo e o rótulo lido.
  - Abas: setas, Home e End.
  - Perguntas frequentes: uma aberta de cada vez.
  - Menu: marca a seção atual; os links são `<a href>` de verdade e rolam até a seção, descontando o cabeçalho.
  - "Pular para o conteúdo" é o primeiro item do Tab.
- **Abertura (`src/frame/Opening.tsx`):** camada no layout raiz que roda junto com o carregamento. Completa (~3 s) na primeira abertura da sessão (`sessionStorage` na web; no app, toda abertura a frio). Curta (~1,2 s) nas seguintes. Parada com "reduzir movimento". Toque, clique ou tecla pulam.
- **Tokens novos:** grupo Landing em `design/tokens.json`, registrado em `docs/design-direcao-a.md`. Inter 500 e 800 vêm do pacote já instalado.
- **`Button`:** ganhou `size="large"`, `IconEnd`, a variante `onBrand`, `accessibilityRole="link"` e `href`/`hrefAttrs`. O `Logo` ganhou `heading={false}`.
- **Contato:** `EXPO_PUBLIC_CONTACT_WHATSAPP` e `EXPO_PUBLIC_CONTACT_EMAIL`. Com WhatsApp, "Chamar no WhatsApp"; sem ele, "Quero ser piloto" por e-mail (decisão do Lucas); sem os dois, o botão some.
- **SEO:** `apps/app/public/index.html` (molde do output single) com título, descrição, Open Graph e o fundo do frame. `public/og-image.png` tem 1200 × 630.
- **Revisão da Web Design Guidelines, o que mudou:**
  - Links falsos (`div`) viraram `<a href>`.
  - Skip link.
  - `aria-hidden` na web onde o app já escondia do leitor de tela: o `accessibilityElementsHidden` não chega ao react-native-web 0.21, e isso valia para o app inteiro (campo, selos, barras, avatares).
  - Ícones decorativos com `aria-hidden`.
  - Barras do painel animadas com `transform`.
- **Conferência de fidelidade:** posições das seções contra `landing-estatica.html`. Hero a 8 px da referência; página 2,5% mais alta, porque os cartões usam o `body` de 16 px e o desenho usa 15 px.

**Ficou de fora:**
- Páginas de Termos e Privacidade (no rodapé, sem link, decisão do Lucas).
- `og:image` com endereço completo: falta o domínio (TODO no `index.html`).
- Controle visível para pausar as animações em loop: hoje a faixa para com o mouse em cima e tudo para com "reduzir movimento". Um botão "Pausar animações" não está no desenho.
- Abas e perguntas não ficam no endereço (não é preciso na landing).

**Redesign premium (07/11/2026, pedido do Lucas, sobre a versão fiel no commit `4d41658`):**
- **Correções:**
  - Cabeçalho sólido em `frame` (o translúcido ficava cinza sobre o fundo claro).
  - Fundo do hero com um campo inteiro em perspectiva (vista de arquibancada): as linhas se desenham ao abrir e uma luz lenta varre o gramado, só na web larga.
- **Hero:**
  - Tipografia com mais contraste (hero 68 px, seções 56 px).
  - O celular inclina com o mouse e os cartões andam ao contrário (paralaxe), com sombra e brilho fino.
  - Selo "AO VIVO" e o placar que dá um pulo ao mudar.
  - Botão "Pausar animações".
- **"Como funciona":** contado com a rolagem; o celular fica fixo e a tela muda a cada passo (criar escolinha, importar planilha, chamada). No celular, cada passo mostra a sua tela.
- **Placar de estádio:** os números (30 s, 3 min, 0) contam ao aparecer.
- **Mosaico:**
  - No hover, as barras crescem, a planilha importa e o foguinho acende.
  - Brilho que segue o cursor.
  - 5 cores de clube que trocam a página dos pais em miniatura.
- **Revelação escalonada:** seções e cartões aparecem em sequência.
- **Barra no celular:** "Quero ser piloto" fixa embaixo, entre o hero e a seção do piloto.
- **Regras de movimento:** nada em loop no celular nem em tela de toque; tudo parado com "reduzir movimento".
- **Conferência:** Chrome (o Edge usa o mesmo motor). O Safari não foi testado (desenvolvimento no Windows); se o celular fixo falhar lá, a versão sem fixar já existe e serve de volta.

**Segunda rodada (07/11/2026), depois da crítica da Impeccable** (nota 23/32; arquivo local em `.impeccable/critique/`):
- **Conversão:**
  - `pnpm build:web` falha se a landing ficar sem contato (decisão do Lucas).
  - "Salvar chamada" de verdade no hero, com resumo das faltas e "Refazer chamada".
  - Faixa "Apito final" depois do FAQ.
  - A barra do celular volta depois do piloto.
  - Passos esmaecidos a 60%, por contraste.
  - A abertura sai pelo relógio se a aba não desenhar quadros.
- **Interações:**
  - Cartões do problema que viram (problema e solução).
  - Barras da presença tocáveis e prévia da mensagem real aos pais.
  - Mosaico sem buraco.
  - Abas que trocam a tela de um celular (painel do dono, chamada, página do pai).
  - A cor de clube atravessa a página.
  - Confiança com ficha de aluno ("ver como professor", "sem sinal").
  - Arquibancada em volta do campo do hero, que faz a ola quando o visitante marca ou salva a chamada e acende no Pix (só web larga com mouse).
- **Ficou de fora:**
  - Termos e Privacidade continuam texto, como o Lucas decidiu.
  - Vagas restantes do piloto, que dependem de número real vindo de configuração.
  - No celular a página tem cerca de 14 mil px; vale avaliar depois um índice ou telas mais curtas no "Como funciona".
  - Um teste da abertura estourou o tempo uma vez com a suíte inteira em paralelo e passou ao repetir; se voltar a acontecer, dividir o avanço do relógio em passos.

## 30. Grade semanal das turmas (calendário)

**Objetivo:** o dono, o administrador e o treinador veem a semana de treinos num relance, como uma agenda (estilo Google Calendar). Pedido do Lucas em 12/11/2026, para ocupar o espaço vazio do início, embaixo de "Treinos de hoje" (print em `docs/design/bugs/tarefa-30-inicio-espaco-vazio.png`).

**Escopo:**
- **Onde:** no início, cartão "Treinos da semana" logo abaixo de "Treinos de hoje", na mesma coluna (a da esquerda, ao lado dos sumidos). "Treinos de hoje" e a chamada continuam como estão. O link "Ver semana" de "Treinos de hoje" passa a levar até essa grade.
- **Computador (1440 px):** grade com 7 colunas (segunda a domingo) e linhas de horário. A faixa de horas vai do início da turma mais cedo ao fim da mais tarde da escola, arredondada para a hora cheia. Cada turma é um bloco no dia e no horário dela, com nome, horário e número de alunos. Turmas no mesmo horário ficam lado a lado, sem se cobrir. O dia de hoje fica destacado, com uma linha da hora atual.
- **Celular (390 px):** 7 colunas não cabem. Seletor de dia (Seg a Dom, hoje marcado) e, embaixo, os blocos daquele dia na linha do tempo.
- **Toque no bloco:** abre a tela da turma. No bloco de hoje, também um atalho para a chamada.
- **Dados:** os que a turma já tem (dias, horário de início e fim). Sem migração e sem tabela nova. Turma arquivada não aparece. Turma criada ou editada aparece na grade assim que a pessoa volta para a tela (leitura de novo ao focar).
- **Quem vê:** dono, administrador e treinador, todas as turmas da escola. Hoje não existe ligação "treinador ↔ turmas dele"; filtrar "minhas turmas" fica para a fase 2.
- **Semana atual só.** A grade é igual toda semana enquanto não houver cancelamento ou feriado; navegar entre semanas fica para quando isso existir.
- **Visual:** cores das turmas dentro da paleta do FUTFuture (azul e variações, nunca laranja, que é só da sequência). A cor não é a única forma de diferenciar: o nome da turma está sempre no bloco. Componente novo de grade: antes de codar, mostrar o desenho ao Lucas (o design system não tem esse componente). Sem biblioteca de calendário; feito com os componentes-base.
- Estados de carregando, erro e vazio ("Nenhuma turma ainda", com "Nova turma" para quem pode criar). Entra em `/dev/telas`.
- **Conferir e corrigir o Início em 768 px;** hoje a coluna dos sumidos e das sequências fica com uns 100 px e os nomes quebram letra a letra (visto na tarefa 31, na moldura de 768 px do `/dev/telas`).

**Pronto quando:** uma turma criada aparece na grade no dia e no horário certos sem recarregar a página; duas turmas no mesmo horário aparecem lado a lado; a grade funciona em 390 e 1440 px sem rolagem horizontal da página; o treinador vê a grade, mas não o botão "Nova turma"; testes cobrem o cálculo da faixa de horas e o encaixe das turmas que se sobrepõem (funções puras em `shared`).

**Feito (12/11/2026):** cartão "Treinos da semana" (`WeekScheduleCard`) embaixo de "Treinos de hoje"; o "Ver semana" rola até ele e leva o foco junto. Na coluna do computador (uns 640 px), 7 colunas com a coluna de cada dia proporcional ao número de turmas ao mesmo tempo; sem largura para a semana (celular, 768 px), um dia por vez com abas, abrindo em hoje. Ajustes do Lucas no plano: 2 horas ou mais seguidas sem treino viram uma faixa compacta "Sem treinos das 10h às 17h" (no celular, dentro do dia escolhido); todo bloco abre a turma, sem balão (o atalho para a chamada continua em "Treinos de hoje"); nome quebrando por palavra, nunca letra a letra, inteiro no `title` e no rótulo do leitor de tela. Funções puras em `shared` (`hourRange`, `layoutDay`, `weekSchedule`, `timelineSegments`, `timelineOffset`, `gapLabel`, `weekRangeLabel`), com testes. Tokens novos: `size-calendar-hour` 48, `size-calendar-gutter` 40, `size-calendar-lane-min` 60 e `size-column-min` 320. **Início em 768:** com menos de `size-column-min` na coluna da direita, uma coluna só (hoje, semana, sumidos, sequências) e os cartões de resumo no carrossel do celular (em 2 × 2 o valor em dinheiro cortava); no topo, as ações descem para baixo do título ("Boa tarde" quebrava letra a letra). Estados de carregando, erro e vazio ("Nenhuma turma ainda", com "Nova turma" só para dono e administrador) em `/dev/telas`, com o início do treinador e turmas sobrepostas. Conferido no Chrome em 390, 768 e 1440. Revisão com a Web Design Guidelines: o foco vai para o cartão depois do "Ver semana". **Ficou de fora:** navegar entre semanas, cancelamentos e feriados; "minhas turmas" do treinador (fase 2); Ctrl+clique e clique do meio nos blocos (o app todo navega por botão, nunca por `Link`; trocar é decisão para o app inteiro); setas entre as abas do dia (mesmo padrão da `TabBar`). Os dois foram registrados na tarefa 25 como pendência de acessibilidade do app inteiro.

## 31. Correções: painel dos sumidos e horário no cadastro da turma

**1. Painel "Sumidos dos treinos" com defeito (bug).** Ao tocar em "Mandar mensagem aos pais", o painel (`WhatsAppPanel`) abre como balão colado no botão, que fica no pé do cartão: o balão sai para baixo da tela, fica estreito, o nome quebra em três linhas ao lado do botão e a rolagem é minúscula (print em `docs/design/bugs/tarefa-31-painel-sumidos.png`, janela de uns 460 px de largura, ainda no modo "web larga"). Escopo: trocar o balão ancorado por uma janela centralizada no computador (largura de leitura, altura até cerca de 80% da tela, rolagem só dentro da lista, fechar com Esc e clique fora) e por tela cheia ou folha de baixo no celular e em janela estreita. Em cada linha, nome e detalhe em cima e o botão embaixo quando não couberem lado a lado. Conferir o mesmo painel nas mensalidades atrasadas (ele é compartilhado) e o ponto em que a tela troca de modo. Pronto quando: a lista aparece inteira e legível em 390 e 1440 px, com rolagem dentro do painel quando há muitos alunos, e há teste ou conferência em `/dev/telas` do caso que quebrava.

**2. Horário da turma: campo nativo na web.** Hoje "Começa" e "Termina" são campos de texto com máscara (digita 1800 e vira 18:00). Decisão do Lucas em 12/11/2026, depois de ver um seletor em janela com a grade de 15 em 15 minutos (não gostou; a grade e o seletor saíram): **na web**, o campo nativo de hora do navegador (`input type="time"`, só quando `Platform.OS === 'web'`), com rótulo, borda, fonte e erro do tema, igual ao `TextField`; digitar e as setas continuam funcionando; sem `step`, para aceitar qualquer minuto (18:10 continua valendo). **No celular**, fica o `TextField` atual com a máscara (`formatTimeInput`) e o teclado numérico. **Duração:** ao mudar o início com o fim vazio, o fim vira início + 1h; com o fim preenchido, a duração é mantida (18:00–19:30 e início 18:15 → 18:15–19:45); no celular, só a hora completa conta ("18" e "18:3" no meio da digitação não mexem no fim). Sem biblioteca nova. Pronto quando: na web dá para escolher e digitar a hora no campo nativo, 18:10 aparece certo, o fim antes do início continua sendo recusado com a frase de erro atual, a regra da duração tem teste nos dois casos, e funciona em 390 e 1440 px.

**Feito (12/11/2026):** componente novo `Dialog` (janela centralizada na web larga, até `size-dialog` de 560 px e 80% da altura, sobre o token novo `scrim`; tela cheia no celular, na área segura), com título e "Fechar" fixos e só o corpo rolando; fecha no "Fechar", no Esc, no voltar do Android e tocando fora; o foco vai para o título ao abrir, o Tab não sai dela (o resto do app fica `inert` na web, sem biblioteca, e escondido do leitor de tela no celular) e, ao fechar, o foco volta para quem abriu. O `WhatsAppPanel` (sumidos e mensalidades atrasadas) passou do balão ancorado para o `Dialog`, e abaixo de 480 px de lista o botão vai para baixo do nome; o `Popover` perdeu o modo tela cheia. Campo de hora `TimeField`: na web, `input type="time"` sem `step`; no celular, o `TextField` com máscara. Regra da duração em `shared` (`completeTime`, `addMinutes`, `nextEndTime`), com testes. `/dev/telas` com oito sumidos (nome longo), moldura de 768 px e a tela "Editar turma" (18:10–19:30). Conferido no Chrome em 390, 768 e 1440. Revisão com a Web Design Guidelines (na segunda tentativa; na primeira, o GitHub recusou a conexão) nos arquivos alterados: o rótulo do campo de hora virou `<label>` (clicar leva ao campo), o campo ganhou `name` e `autocomplete="off"`, e a lista da janela não arrasta a página de trás ao chegar no fim (`overscroll-behavior: contain`). **Ficou de fora:** o Início em 768 px (coluna dos sumidos e das sequências com uns 100 px) foi para a tarefa 30. Nas ferramentas de `/dev/telas`, os links de troca de tela ficam fora do app e continuam alcançáveis pelo Tab com a janela aberta (no app não há nada fora da moldura).

## 32. ⚠️ Nome do professor na equipe

**Objetivo:** hoje quem aceita o convite aparece na Equipe só pelo e-mail. Pedido do Lucas em 12/11/2026: cada pessoa da equipe tem nome e sobrenome e, se quiser, um apelido ("Prof. Léo"), mostrados no lugar do e-mail.

**Escopo:**
- **Dados:** nome completo (obrigatório ao aceitar o convite) e apelido (opcional), guardados por escola em `school_members` (ex.: `full_name`, `nickname`). Migração com RLS e teste de isolamento: ninguém lê nem muda o nome de membro de outra escola.
- **Quem muda:** cada pessoa muda o próprio nome e apelido; o dono muda o de qualquer um da equipe. Admin e treinador não mudam o dos outros. Papel e escola continuam fora do alcance dessa edição (column grants só nas duas colunas).
- **Ao aceitar o convite:** a tela pede o nome completo e o apelido (opcional) antes de "Entrar na equipe".
- **Onde aparece:** na Equipe, o apelido (ou o nome, se não houver apelido) em destaque e o e-mail embaixo. O dono também tem nome: pedir no onboarding ou na primeira vez que abrir a Equipe. Membros antigos sem nome aparecem pelo e-mail até preencherem.
- **Tela:** editar o próprio nome numa tela "Meus dados" (ou no menu da conta); o dono edita os outros pela Equipe.
- Regras de texto (tamanho, espaços) em `shared`, com testes.

**Pronto quando:** o treinador que aceita o convite já aparece na Equipe com o nome; ele muda o próprio apelido e o dono vê a mudança; um admin não consegue mudar o nome de outra pessoa (teste no banco); o SQL foi revisado pelo Lucas antes do `db:migrate`.

**Feito (12/11/2026):** colunas `full_name` e `nickname` em `school_members` (migração `20261112120000_team_member_names.sql`, revisada pelo Lucas antes do `db:migrate`). Decisão do Lucas no plano: gravação só por função security definer, sem grant de update novo. `set_member_name` aceita o próprio membro ou o dono da escola; `accept_school_invite` e `create_school` trocaram de assinatura (as antigas saíram com `drop function`) e passaram a exigir o nome. Regras de texto em `shared` (`memberNameSchema`, espaços juntados, nome e sobrenome, até 120 letras no nome e 30 no apelido, contadas como no Postgres) com os mesmos casos rodando no banco. Testes de banco: admin e coach mudam o próprio nome, admin não muda o de outra pessoa, o dono muda o de todos (inclusive de outro dono), ninguém mexe em membro de outra escola, update direto falha para o dono e para o próprio membro. Telas: o convite pede nome completo e apelido antes de "Entrar na equipe"; o cadastro da escola pede o nome do dono; tela nova "Meus dados" (todos os papéis), no menu da conta no computador e no início no celular; na Equipe, apelido ou nome em destaque e o e-mail embaixo, "Editar nome" numa janela (`Dialog`) para o dono, aviso "Como você quer aparecer na equipe?" só para o dono sem nome, e a lista lida de novo ao voltar à tela. `/dev/telas` com nomes (apelido, só nome, membro antigo, e-mail longo, dono sem nome) e "Meus dados". Conferido no Chrome em 390 e 1440. Revisão com a Web Design Guidelines: campos de nome sem correção automática; o botão do aviso no tamanho do texto no computador. **Ficou de fora:** `name` nos campos de texto (o `TextField` do app não repassa `name`; vale para todos os formulários, registrado como pendência de acessibilidade na tarefa 25), focar o primeiro erro ao salvar e avisar antes de sair com alteração não salva (nenhum formulário do app faz hoje). A tela do convite não está em `/dev/telas` (usa o Supabase de verdade) e não foi conferida no Chrome, só pelos testes; falta aceitar um convite de verdade no projeto de dev em 390 e 1440. A skill Awesome Design precisa de clone e não foi usada.

## 33. ⚠️ Ligação treinador ↔ turmas

**Adiada (17/11/2026, decisão do Lucas):** fica para depois das conversas com os donos. Escolinha pequena costuma ter um treinador só, ou o dono treinando, e aí a restrição não ajuda. Perguntar nas conversas: quantos treinadores a escola tem, e se o dono quer que cada um veja só as suas turmas. O plano completo (SQL, políticas, telas e testes) foi feito na sessão de 17/11 e não foi aplicado. Pontos que a revisão levantou e que precisam voltar quando ela for retomada: conferir todas as funções `security definer` que o treinador alcança (elas ignoram o RLS) e não mostrar e-mail de treinador ao admin.

**Objetivo (pedido do Lucas na tarefa 16, 16/11/2026):** hoje o treinador vê todas as turmas. O dono define as turmas de cada treinador, e o treinador passa a ver só as suas.

**Escopo:**
- **Dados:** ligação treinador ↔ turma por escola (ex.: tabela `class_group_coaches` com `school_id`, `class_group_id`, `member_id`), com FK composta da mesma escola, RLS e teste de isolamento. Quem muda a ligação (só o dono, ou também o admin) se decide no plano.
- **Tela:** o dono escolhe as turmas de cada treinador (pela Equipe ou pela turma).
- **O treinador vê só as suas turmas** na chamada, na grade da semana, nos sumidos dos treinos e nos comunicados. Treinador sem turma vê o aviso de que ainda não tem turma.
- **Decidir no plano:** se o treinador escreve comunicados para as turmas dele (hoje só dono e admin escrevem; ver tarefa 16).

**Pronto quando:** o dono liga um treinador a uma turma e ele vê só aquela turma na chamada, na grade, nos sumidos e nos comunicados (teste no banco: o treinador não lê chamada nem comunicado de outra turma); o SQL foi revisado pelo Lucas antes do `db:migrate`.
