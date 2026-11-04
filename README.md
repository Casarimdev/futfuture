# FUTFuture

Gestão de escolinhas esportivas: turmas, alunos, mensalidades no Pix Automático, chamada e comunicação com os pais.

## Começando

1. Siga o `docs/setup-windows.md` para instalar as ferramentas.
2. Copie `.env.example` para `.env` e preencha com as chaves do seu projeto Supabase de desenvolvimento.
3. Rode:

```bash
pnpm install
pnpm supabase login
pnpm supabase link --project-ref <id-do-projeto-de-dev>
pnpm db:migrate
pnpm dev
```

A API sobe em `http://localhost:3333` (teste com `/health`) e o app na web em `http://localhost:8081`.

## Documentação

| Arquivo | Conteúdo |
| --- | --- |
| `CLAUDE.md` | Regras do projeto para o Claude Code (e para qualquer pessoa que for codar) |
| `docs/produto.md` | O que estamos construindo, para quem e por quê |
| `docs/arquitetura.md` | Estrutura, modelo de dados, isolamento por escola, pagamentos |
| `docs/entrevistas.md` | Registro das conversas de validação com escolinhas |
| `docs/design-direcao-a.md` | Direção visual escolhida (A · Placar): moldura, sombras, movimento, busca |
| `docs/design-system.md` | Cores, fontes, componentes e voz do produto |
| `design/tokens.json` | Valores do design system (fonte da verdade do tema) |
| `docs/fase-1-tarefas.md` | Tarefas da Fase 1, em ordem, com critério de pronto |
| `docs/setup-windows.md` | Como preparar a máquina Windows |

## Como trabalhamos

- Uma tarefa por vez, uma branch e um PR por tarefa.
- Testes e lint passando antes de qualquer merge.
- Código de pagamento e de permissões sempre revisado linha a linha.
