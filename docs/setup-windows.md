# Preparando a máquina (Windows)

Passo a passo para desenvolver o FUTFuture no Windows. Faça uma vez.

## 1. Ferramentas básicas

| Ferramenta | Para quê | Como instalar |
| --- | --- | --- |
| Git for Windows | Git e o Git Bash (onde o Claude Code roda) | git-scm.com |
| Node.js LTS | Rodar API e app | nodejs.org (versão LTS) |
| pnpm | Gerenciar o monorepo | No terminal: `corepack enable` e depois `corepack prepare pnpm@latest --activate` |
| VS Code ou Cursor | Editor | O que você já usa |
| Supabase CLI | Migrações do banco | Fica como dependência do projeto (tarefa 1), rodando com `pnpm supabase ...`. Instalação global com `npm -g` não é suportada; se quiser global, use o Scoop |
| GitHub CLI (opcional) | Criar repositório e PRs pelo terminal | cli.github.com |

Confira:

```bash
git --version
node --version
pnpm --version
```

(O `supabase --version` passa a funcionar como `pnpm supabase --version` depois da tarefa 1.)

## 2. Git: finais de linha

No Windows, configure para não bagunçar os arquivos:

```bash
git config --global core.autocrlf false
git config --global init.defaultBranch main
```

O repositório tem um `.gitattributes` que força `LF` em tudo.

## 3. Banco de dados: Supabase na nuvem para desenvolvimento

Para não depender do Docker no Windows, use um projeto Supabase gratuito só para desenvolvimento:

1. Crie uma conta em supabase.com.
2. Crie um projeto chamado `futfuture-dev` (região São Paulo, se disponível).
3. Em Project Settings → API Keys, copie a URL e a chave **publishable** (`sb_publishable_...`) para o `.env` da raiz, em `SUPABASE_URL`/`SUPABASE_PUBLISHABLE_KEY` e também em `EXPO_PUBLIC_SUPABASE_URL`/`EXPO_PUBLIC_SUPABASE_PUBLISHABLE_KEY` (o app só recebe as `EXPO_PUBLIC_`).
4. A chave **secret** (`sb_secret_...`) vai **só** em `SUPABASE_SECRET_KEY`, usada pela API (`apps/api/src/system`) e pelos testes de RLS. Nunca no app, nunca no Git.
5. Depois da tarefa 1, conecte o CLI: `pnpm supabase login` e `pnpm supabase link --project-ref <id-do-projeto>`.
6. Configure o login (Authentication), como na tarefa 4:
   - Sign In / Providers → Email: ligado; **Confirm email desligado** (só no dev, até o domínio ser verificado no Resend); tamanho mínimo da senha **8**; requisitos da senha **letras e números**; **"Require current password when updating" desligado** (senão o "Esqueci a senha" não funciona). "Allow new users to sign up" ligado.
   - Emails → Templates → **Reset Password** e **Confirm signup**: o texto mostra o código `{{ .Token }}` (não o link), em português.
   - Emails → SMTP Settings: SMTP próprio com o **Resend** (a chave do Resend fica só no painel do Supabase, nunca no repositório). Com o remetente de teste do Resend, os e-mails só chegam no e-mail do dono da conta do Resend. Antes do primeiro piloto: verificar o domínio próprio no Resend e ligar a confirmação de e-mail.
   - URL Configuration → Site URL: `http://localhost:8081`.
   - Project Settings → JWT Keys: de preferência as chaves assimétricas (padrão em projetos novos).

**Nunca use esse projeto para dados reais.** Para produção haverá outro projeto, criado depois.

Se quiser banco local depois: instale o Docker Desktop (com WSL2) e use `supabase start`.

## 4. Testar o app no celular

- **Android:** instale o app **Expo Go** no celular. Com `pnpm dev` rodando, leia o QR Code. PC e celular precisam estar na mesma rede Wi-Fi.
- **iPhone:** também funciona com o Expo Go, sem precisar de Mac.
- **Telas que chamam a API (ex.: importar alunos) no celular:** o celular não enxerga o `localhost` do PC. Só em desenvolvimento:
  1. Descubra o IP do PC na rede: no PowerShell, `ipconfig` → "Endereço IPv4" do Wi-Fi (ex.: `192.168.0.10`).
  2. No `.env` da raiz: `EXPO_PUBLIC_API_URL=http://192.168.0.10:3333` e `API_HOST=0.0.0.0` (a API passa a aceitar conexões da rede, não só do próprio PC).
  3. Celular e PC no mesmo Wi-Fi (rede privada, não a de convidados).
  4. Libere a porta 3333 no Firewall do Windows, só na rede privada. No PowerShell como administrador: `New-NetFirewallRule -DisplayName "FUTFuture API (dev)" -Direction Inbound -Protocol TCP -LocalPort 3333 -Action Allow -Profile Private`. Para tirar depois: `Remove-NetFirewallRule -DisplayName "FUTFuture API (dev)"`.
  5. Reinicie o `pnpm dev` (o Expo só lê o `.env` ao subir).
  6. Quando terminar, volte `API_HOST` para vazio e `EXPO_PUBLIC_API_URL` para `http://localhost:3333`. Na web, o `API_CORS_ORIGINS` precisa ter `http://localhost:8081`.
- **Web:** `pnpm dev` também abre a versão web no navegador.
- Publicar nas lojas (mais para frente) será com o EAS Build da Expo, que compila na nuvem. Também não precisa de Mac.

## 5. Claude Code

1. Abra o Git Bash na pasta do repositório.
2. Rode `claude`.
3. Primeira mensagem sugerida:

> Leia o CLAUDE.md e todos os arquivos em docs/. Depois me diga, em poucas linhas, o que entendeu do projeto e qual é o plano para a tarefa 1. Não escreva código ainda.

4. Revise o plano, ajuste se precisar, e só então diga "pode fazer".

## 6. Repositório no GitHub

```bash
git init
git add .
git commit -m "docs: documentação inicial do FUTFuture"
gh repo create futfuture --private --source=. --push
```

Deixe o repositório **privado**. Depois, em Settings → Branches, proteja a `main`: exigir PR e CI verde antes do merge.
