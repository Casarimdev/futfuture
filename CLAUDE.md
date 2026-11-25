# CLAUDE.md

Instruções para o Claude Code neste repositório. Leia este arquivo inteiro antes de qualquer tarefa.

## O que é o FUTFuture

Sistema de gestão para escolinhas esportivas (começando por futebol, futsal e fut7 em Taubaté e no Vale do Paraíba). O dono da escolinha cadastra turmas e alunos, cobra as mensalidades no automático e se comunica com os pais. Os pais pagam e acompanham o filho sem precisar instalar nada.

Promessa do produto: **a escolinha recebendo a primeira mensalidade no mesmo dia em que começa a usar.**

Contexto completo em `docs/produto.md`. Arquitetura e modelo de dados em `docs/arquitetura.md`. Visual em `docs/design-system.md`. Tarefas em `docs/fase-1-tarefas.md`.

## Como trabalhar neste repositório

1. **Uma tarefa por vez.** O usuário vai pedir "faça a tarefa N" de `docs/fase-1-tarefas.md`. Faça só ela. Se perceber que precisa de algo de outra tarefa, pare e pergunte.
2. **Antes de codar, mostre o plano** em poucas linhas: arquivos que vai criar ou mudar, migrações, testes. Espere o OK do usuário.
3. **Uma branch por tarefa**: `tarefa-NN-nome-curto`. Commits pequenos e descritivos em português.
4. **Toda tarefa termina com testes passando** (`pnpm test`) e lint limpo (`pnpm lint`). A tarefa só está pronta quando cumpre o "Pronto quando" escrito nela.
5. **Ao terminar**, atualize o status da tarefa em `docs/fase-1-tarefas.md` e escreva um resumo do que mudou e do que ficou de fora.
6. **Não invente requisito.** Se algo não está nos docs, pergunte. Não adicione bibliotecas sem justificar e pedir OK.

## Regras de segurança (inegociáveis)

Este sistema lida com **dinheiro de terceiros** e **dados de crianças**.

- **Segredos nunca no código nem no Git.** Chaves de API, senhas e tokens só em `.env` (que está no `.gitignore`). Sempre atualize o `.env.example` com o nome da variável, nunca com o valor.
- **Isolamento por escola é regra do banco**, via Row Level Security (RLS) do Postgres. Toda tabela com dados de escola tem `school_id` e política RLS. Toda tabela nova vem com teste que tenta ler e escrever dados de outra escola e **precisa falhar**.
- **Requisições de usuário usam o token do usuário**, nunca a service role. A service role (`SUPABASE_SECRET_KEY`, `createAdminClient`, o cliente `admin`) só é permitida em dois lugares:
  - `apps/api/src/system/`, para webhooks de pagamento, jobs agendados e a rota da página do responsável (`system/guardianPage/`, sem login: só chama funções que recebem o token do link, como a `guardian_page_access`);
  - `supabase/tests/`, só para os testes de RLS (`pnpm db:test`, fora do CI).

  O `pnpm lint` falha se ela aparecer em qualquer outro lugar (`scripts/check-service-role.mjs`; as exceções, testes que provam que a chave não vaza, ficam listadas no script com o motivo).
- **Pagamentos só em sandbox** até ordem explícita do usuário. Nenhum código de pagamento é mergeado sem revisão linha a linha do usuário.
- **Dinheiro sempre em centavos, inteiro** (`amount_cents`). Nunca float.
- **Nada de dado real em desenvolvimento.** Seeds e testes usam nomes fictícios.
- **Dados de menores:** coletar o mínimo. CPF, data de nascimento e dados médicos são opcionais, salvo quando o provedor de pagamento exigir. Nunca logar CPF, telefone ou dados médicos.
- **Webhooks** sempre validam a assinatura do provedor e são idempotentes (o mesmo evento recebido duas vezes não pode baixar a cobrança duas vezes).

## Stack

| Camada | Tecnologia |
| --- | --- |
| Monorepo | pnpm workspaces |
| App (Android, iPhone e web) | Expo + React Native + Expo Router, TypeScript estrito |
| API | Node.js LTS + Fastify + TypeScript |
| Validação e tipos compartilhados | Zod, em `packages/shared` |
| Banco, login e arquivos | Supabase (Postgres com RLS, Auth, Storage) |
| Migrações | SQL versionado em `supabase/migrations` (Supabase CLI) |
| Testes | Vitest (api e shared), jest-expo + React Testing Library (app), Playwright (E2E na web) |
| CI | GitHub Actions: lint, typecheck, testes |

Estrutura:

```
apps/
  app/        # Expo (telas do dono, do treinador e do responsável)
  api/        # Fastify (regras de negócio, pagamentos, webhooks, jobs)
packages/
  shared/     # schemas Zod, tipos, regras puras (ex.: parser da importação)
supabase/
  migrations/ # SQL versionado
  seed.sql    # dados fictícios
docs/
```

## Convenções de código

- **Código em inglês, interface em português.** Nomes de tabelas, colunas, variáveis e funções em inglês. Todo texto que o usuário vê em português do Brasil.
- TypeScript `strict`. Sem `any`; se for inevitável, comente o motivo.
- Regras de negócio puras (cálculo de vencimento, juros, sequência de presença, parser de planilha) ficam em `packages/shared`, sem dependência de banco, e com testes unitários.
- Datas: armazenar em UTC (`timestamptz`); datas de calendário (vencimento, dia do treino) como `date`. Fuso de exibição: `America/Sao_Paulo`.
- Telefones no formato E.164 (`+5511...`). CPF armazenado só com dígitos.
- Mensagens de erro para o usuário dizem o que aconteceu e como resolver, sem jargão.

## Visual

- Siga `docs/design-system.md` e a direção visual escolhida em `docs/design-direcao-a.md` (esta prevalece onde houver conflito). Os valores (cores, fontes, espaços, raios) vêm de `design/tokens.json`, através do tema em `apps/app/src/theme/` (criado na tarefa 3).
- **Nunca escreva cor hexadecimal, fonte ou tamanho direto num componente.** Use o tema e os componentes-base.
- Status de cobrança sempre com palavra e ícone, nunca só a cor. Laranja só para a sequência de presença.
- Telas do responsável usam a cor da escola (`SchoolThemeProvider`); telas do dono e do treinador usam o azul do FUTFuture.
- Se uma tela precisar de algo que o design system não tem, pergunte antes de inventar.
- Em toda tarefa de tela, use as skills de design listadas em `docs/ferramentas-design.md` (uso obrigatório; confira antes se estão disponíveis) e confira o layout em 390 e 1440 px antes de entregar.

## Glossário (português → código)

| Domínio | No código |
| --- | --- |
| Escola / escolinha | `school` |
| Dono, administrador, treinador | `school_member` com `role`: `owner`, `admin`, `coach` |
| Turma | `class_group` |
| Aluno / atleta | `student` |
| Responsável (pai, mãe) | `guardian` |
| Matrícula em turma | `enrollment` |
| Mensalidade (configuração) | `tuition_plan` |
| Cobrança | `invoice` |
| Autorização do Pix Automático | `recurring_authorization` |
| Chamada / presença | `attendance` |
| Treino (ocorrência de uma turma num dia) | `session` |
| Comunicado | `announcement` |
| Consentimento LGPD | `consent` |

## Comandos

```bash
pnpm install          # instala tudo
pnpm dev              # sobe a API (http://localhost:3333) e o app na web (http://localhost:8081)
pnpm test             # todos os testes (Vitest em api e shared, jest-expo no app)
pnpm lint             # ESLint + checagem do Prettier
pnpm format           # aplica o Prettier (docs .md, design/tokens.json e as referências em docs/design/landing ficam de fora)
pnpm typecheck        # checagem de tipos em todos os pacotes e em supabase/tests
pnpm build:web        # publica a web (expo export); falha se a landing ficar sem contato (EXPO_PUBLIC_CONTACT_WHATSAPP ou _EMAIL)
pnpm db:migrate       # aplica supabase/migrations no projeto de dev linkado (supabase db push --remote; sem Docker, não usamos o Supabase local). Pede a senha do banco: quem roda é o usuário
pnpm supabase db push --remote --include-seed   # carrega o supabase/seed.sql (dados fictícios) no projeto de dev
pnpm db:test          # testes de RLS em supabase/tests contra o projeto de dev (lê o .env; fora do CI)
pnpm supabase ...     # Supabase CLI do projeto (ex.: pnpm supabase link --project-ref <id>)
pnpm --filter @futfuture/api job generate-monthly-invoices --school <id>   # roda um job à mão (ou mark-overdue, create-pix-charges, send-reminders, send-announcements; --all para todas as escolas). Usa a service role do .env; ver apps/api/src/system/README.md
pnpm --filter @futfuture/api payment:simulate --invoice <id>   # só dev: o provedor fake paga a cobrança pelo webhook local (--amount, --event, --repeat). Precisa do pnpm dev rodando
pnpm --filter @futfuture/app theme:generate   # regenera apps/app/src/theme/tokens.ts depois de mudar o design/tokens.json
# Dados de demonstração (só dev): supabase/demo/demo-seed.sql e demo-clear.sql, rodados à mão no SQL Editor; ver supabase/demo/README.md
# Demonstração no Render (grátis, Supabase de dev, render.yaml): job:demo e payment:simulate:demo leem também o .env.demo (fora do Git) e apontam para lá; ver docs/demo-render.md
```

Para rodar um pacote só: `pnpm --filter @futfuture/api test` (ou `@futfuture/app`, `@futfuture/shared`). No celular, rode `pnpm --filter @futfuture/app start` e leia o QR Code com o Expo Go. O catálogo de componentes fica em `/dev/componentes` e as telas com dados fictícios, sem login, em `/dev/telas` (moldura de celular 390 × 844 ou de computador 1440 × 900, para conferir quebra de linha e sobreposição); as duas só em desenvolvimento.

Dependências que rodam script de instalação precisam ser liberadas em `allowBuilds` no `pnpm-workspace.yaml`.

(Atualize esta seção se os comandos mudarem.)

## Ambiente do desenvolvedor

O desenvolvimento é feito em **Windows**, com Claude Code rodando no Git Bash. Use caminhos e scripts que funcionem no Windows (nada de `rm -rf` em scripts do `package.json`; prefira `rimraf`; nada de variável de ambiente inline como `FOO=bar cmd`, prefira `cross-env` ou arquivos `.env`). Veja `docs/setup-windows.md`.
