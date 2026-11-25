# Demonstração no Render (plano gratuito)

Um FUTFuture no ar, de graça, para abrir no celular e mostrar a amigos. **Não é a produção** (tarefa 25): usa o Supabase de dev, o provedor de pagamento fake e o envio de mensagens fake (não manda nada a ninguém).

Dois serviços, descritos no `render.yaml` da raiz:

| Serviço | Tipo | O quê |
| --- | --- | --- |
| `futfuture-demo` | Static Site | O `pnpm build:web` (`expo export`): landing em `/`, o app e a página do responsável (`/responsavel`) |
| `futfuture-demo-api` | Web Service (Node, free) | A API Fastify (`pnpm --filter @futfuture/api start`) |

Os jobs (cobranças, atrasos, lembretes, comunicados) **continuam rodando do seu computador**, contra o mesmo Supabase de dev.

## Antes de mostrar a alguém (leia)

- **É o Supabase de dev.** Quem criar conta pelo link cria conta lá. Nada de dado real (nome de aluno, telefone, CPF): só nomes fictícios.
- **Crie antes as contas de demonstração e entregue o login pronto.** O e-mail padrão do Supabase (sem SMTP próprio) manda **poucos e-mails por hora**, e cadastro, convite e "esqueci a senha" dependem dele. Com algumas pessoas se cadastrando ao mesmo tempo, os e-mails param de chegar. Deixe prontas, no seu computador, uma conta de **dono** (com a escola, turmas, alunos e cobranças) e uma de **treinador** (convidada pela equipe), e passe e-mail e senha para quem for ver.
- **A API dorme depois de 15 min sem acesso** e a primeira chamada depois disso leva ~1 min. Uns minutos antes, abra `https://<api>.onrender.com/health` (resposta: `{"status":"ok"}`).
- Os e-mails do Supabase (confirmação, "esqueci a senha") levam ao **Site URL** do projeto (hoje o localhost do dev). Não mexemos nisso. Se quiser que o "esqueci a senha" funcione na demonstração, acrescente a URL do site do Render em Supabase › Authentication › URL Configuration › Redirect URLs (mudar o Site URL afeta o dev local).
- O webhook do provedor fake fica na internet, protegido pela assinatura. Por isso o `PAYMENT_WEBHOOK_SECRET` da demonstração é **novo**, diferente do seu `.env`.

## Variáveis

Os valores vão **só no painel do Render** (e no seu `.env.demo`), nunca no Git. O `render.yaml` traz só os fixos que não são segredo.

**API (`futfuture-demo-api`)**

| Variável | Valor | Onde |
| --- | --- | --- |
| `NODE_ENV` | `development` | `render.yaml` |
| `API_HOST` | `0.0.0.0` | `render.yaml` |
| `API_PORT` | `10000` | `render.yaml` |
| `TRUST_PROXY` | `true` | `render.yaml` |
| `PAYMENT_PROVIDER` | `fake` | `render.yaml` |
| `NOTIFICATION_SENDER` | `fake` | `render.yaml` |
| `SUPABASE_URL` | URL do projeto de dev | painel |
| `SUPABASE_PUBLISHABLE_KEY` | `sb_publishable_...` | painel |
| `SUPABASE_SECRET_KEY` | `sb_secret_...` (webhook e página do responsável) | painel |
| `PAYMENT_WEBHOOK_SECRET` | segredo novo, 32+ caracteres | painel |
| `API_CORS_ORIGINS` | `https://<site>.onrender.com` | painel |
| `GUARDIAN_PAGE_URL` | `https://<site>.onrender.com/responsavel` | painel |

**Site (`futfuture-demo`, lidas no build)**

| Variável | Valor | Onde |
| --- | --- | --- |
| `EXPO_PUBLIC_SUPABASE_URL` | URL do projeto de dev | painel |
| `EXPO_PUBLIC_SUPABASE_PUBLISHABLE_KEY` | `sb_publishable_...` | painel |
| `EXPO_PUBLIC_API_URL` | `https://<api>.onrender.com` | painel |
| `EXPO_PUBLIC_DEMO_MODE` | `false` | `render.yaml` |
| `EXPO_PUBLIC_CONTACT_WHATSAPP` / `EXPO_PUBLIC_CONTACT_EMAIL` | contato público do FUTFuture (pelo menos um; sem nenhum, o build falha) | painel |

Gerar o segredo: `node -e "console.log(require('crypto').randomBytes(32).toString('hex'))"`.

### Por que `NODE_ENV=development`

O Render define `NODE_ENV=production` sozinho na API, e o provedor fake (de pagamento e de mensagens) é recusado em produção. A trava continua no código, sem exceção. A demonstração declara `NODE_ENV=development` no `render.yaml`, e a produção de verdade nunca declara.

### Por que `TRUST_PROXY=true`

Atrás do proxy do Render, sem isso, todo mundo chega com o IP do proxy, e o limite de tentativas da página do responsável (30 inválidos e 600 pedidos em 15 min por IP) seria de todos juntos. Com `TRUST_PROXY=true`, a API lê o IP de cada pessoa no `X-Forwarded-For`. Sem a variável, fica como antes (o IP da conexão). Fora de proxy, não ligue: qualquer um mandaria o cabeçalho e escolheria o próprio IP. A configuração da produção continua anotada na tarefa 25.

## Passo a passo no painel

1. Render › **New** › **Blueprint** › escolha o repositório (branch `main`). Ele lê o `render.yaml` e pede as variáveis do painel.
2. Preencha as do Supabase, o `PAYMENT_WEBHOOK_SECRET` novo e o contato da landing. As URLs ainda não existem: ponha um valor provisório (ex.: `https://futfuture-demo.onrender.com` e `https://futfuture-demo-api.onrender.com`).
3. Depois do primeiro deploy, veja as URLs de verdade de cada serviço (se o nome já existia no Render, ele põe um sufixo). Corrija `API_CORS_ORIGINS`, `GUARDIAN_PAGE_URL` (API) e `EXPO_PUBLIC_API_URL` (site).
4. **Redeploy do site** (as `EXPO_PUBLIC_` entram no build) e **restart da API**.
5. No seu computador: copie o `.env.demo.example` para `.env.demo` e preencha (as três variáveis).

Cada commit no `main` publica de novo o serviço que mudou (`buildFilter` no `render.yaml`).

Se o build falhar no `npm install -g pnpm@12.16.1`, troque no `render.yaml` por `npx --yes pnpm@12.16.1 install --frozen-lockfile` (e o mesmo prefixo no `pnpm build:web`).

## O que muda no site publicado

- `/` abre a landing (sem login). Qualquer caminho sem arquivo (`/inicio`, `/turmas/...`, `/responsavel`, `/convite/...`) abre o app, inclusive com link direto ou recarregando a página (rewrite para o `index.html`).
- `/dev/componentes` e `/dev/telas` não existem: no build, `__DEV__` é falso e elas voltam para `/`. O botão do catálogo no início também some.
- `EXPO_PUBLIC_DEMO_MODE=false`: o início mostra o financeiro de verdade (as cobranças do job, pagas pelo simulador). Com `true`, mostra valores fictícios com o selo "Demonstração" (mude no painel e faça redeploy do site).

## Jobs e simulador do seu computador

O `.env.demo` vale por cima do `.env`, só nestes dois scripts (o `pnpm dev` continua no localhost). Se o arquivo não existir, eles param com erro, em vez de rodar contra o local.

```bash
pnpm --filter @futfuture/api job:demo generate-monthly-invoices --school <id>
pnpm --filter @futfuture/api job:demo create-pix-charges --school <id>
pnpm --filter @futfuture/api job:demo send-reminders --school <id>     # links para o site do Render
pnpm --filter @futfuture/api payment:simulate:demo --invoice <id>      # outcome: paid
pnpm --filter @futfuture/api payment:simulate:demo --invoice <id> --repeat   # 2ª volta: duplicate
```

O simulador assina o evento com o `PAYMENT_WEBHOOK_SECRET` do `.env.demo`, do mesmo jeito que faz no local, e manda para `PAYMENT_SIMULATE_API_URL`. Acorde a API antes (`/health`), senão a primeira chamada pode demorar.

## Conferir depois do deploy

- `https://<api>.onrender.com/health` → `{"status":"ok"}`.
- `/` mostra a landing; recarregar em `/inicio` (logado) continua em `/inicio`; `/dev/telas` vai para `/`.
- Na ficha de um aluno, "Enviar link da página": o link começa com `https://<site>.onrender.com/responsavel#`, abre e continua abrindo ao recarregar.
- Sem erro de CORS no console do navegador.
- `payment:simulate:demo` → `outcome: paid`; com `--repeat`, a segunda volta `duplicate`.
- No celular (390 px): landing e página do responsável.
