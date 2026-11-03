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
3. Em Project Settings → API, copie a URL e a `anon key` para o `.env`.
4. A `service_role key` vai **só** no `.env` da API. Nunca no app, nunca no Git.
5. Depois da tarefa 1, conecte o CLI: `pnpm supabase login` e `pnpm supabase link --project-ref <id-do-projeto>`.

**Nunca use esse projeto para dados reais.** Para produção haverá outro projeto, criado depois.

Se quiser banco local depois: instale o Docker Desktop (com WSL2) e use `supabase start`.

## 4. Testar o app no celular

- **Android:** instale o app **Expo Go** no celular. Com `pnpm dev` rodando, leia o QR Code. PC e celular precisam estar na mesma rede Wi-Fi.
- **iPhone:** também funciona com o Expo Go, sem precisar de Mac.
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
