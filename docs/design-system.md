# Design system

Sistema visual do FUTFuture. Vale para o app (Android, iPhone), a versão web e o site.

> **Direção visual escolhida em 04/11/2026: A · Placar.** As regras novas (moldura azul-marinho, sombras, movimento, busca) estão em `docs/design-direcao-a.md` e prevalecem sobre este arquivo onde houver conflito. Desde a tarefa 22 este arquivo já segue a direção A (cartões com sombra, moldura, movimento); os valores novos (sombras, durações, larguras da moldura) estão em `design/tokens.json`.

**Fonte da verdade dos valores:** `design/tokens.json` (cores claro e escuro, tipografia, espaçamentos, raios, tamanhos). O código nunca escreve uma cor, fonte ou tamanho "na mão": tudo vem do tema gerado a partir desse arquivo (tarefa 3).

## Para quem desenhamos

- **Dono e treinador**, muitas vezes na beira do campo, no sol, com uma mão ocupada e um Android simples.
- **Responsável (pai, mãe)**, que abre um link pelo WhatsApp e quer pagar e saber do filho em poucos segundos.

Na dúvida, escolha o que se lê melhor no sol e se resolve com menos toques.

## Princípios

1. **Uma tarefa por tela.** Cada tela tem um botão principal, e só um.
2. **Ler no sol.** Fundo claro por padrão. Texto com contraste de 4,5:1 ou mais; botões e números importantes com 7:1 sempre que possível.
3. **Cada cor tem um significado só.** Azul é o FUTFuture e as ações. Laranja é a sequência de presença. Verde, âmbar e vermelho são status de pagamento. Nunca troque esses papéis.
4. **A escola em primeiro plano para o pai.** Nas telas do responsável e do aluno aparecem a cor e o escudo da escolinha. O FUTFuture aparece só como "feito com FUTFuture" no rodapé.
5. **Sem poluição.** Menu com poucos itens; o resto aparece quando o dono ativa.

## Cores (tema claro)

| Token | Valor | Uso |
| --- | --- | --- |
| `brand` | #1D4ED8 | Botão principal, item ativo, links, barras de progresso (telas do dono e do treinador) |
| `brand-strong` | #1E40AF | Botão pressionado, cabeçalho do dono |
| `on-brand` | #FFFFFF | Texto sobre `brand` |
| `brand-tint` | #DBEAFE | Destaque leve, item selecionado, aviso informativo |
| `ink` | #0F172A | Texto principal e valores em dinheiro |
| `ink-muted` | #475569 | Legendas, datas, rótulos. Nunca para dinheiro |
| `surface` | #F4F6FA | Fundo das telas |
| `surface-raised` | #FFFFFF | Cartões, listas, barra de navegação, campos |
| `border` | #E2E8F0 | Divisórias decorativas |
| `border-strong` | #64748B | Borda de campos e botões secundários |
| `focus` | #1D4ED8 | Anel de foco de 2px |
| `school` | cor escolhida pela escola (padrão #1D4ED8) | Só nas telas do responsável e do aluno |
| `on-school` | #FFFFFF ou `ink` | Texto sobre `school`, escolhido pelo contraste |
| `streak` | #EA580C | Só a sequência de presença (foguinho, barras da meta) |
| `streak-text` | #C2410C | Número e texto da sequência |
| `success` / `success-tint` | #15803D / #DCFCE7 | Status Pago |
| `warning` / `warning-tint` | #B45309 / #FEF3C7 | Status Pendente |
| `danger` / `danger-tint` | #B91C1C / #FEE2E2 | Status Atrasado e erros |

O tema escuro existe como opção do usuário, nunca como padrão. Os valores dele estão em `design/tokens.json`.

### Regras de cor

- `surface` como fundo de tela, `surface-raised` para cartões, com `shadow-card` (e `shadow-card-hover` ao passar o mouse). Sombras e movimento seguem `docs/design-direcao-a.md`.
- Sobre `frame` (menu e topo escuros), só os tokens de moldura: `on-frame`, `on-frame-muted`, `frame-accent`, `frame-line`, `frame-success`, `brand-bright`. O anel de foco sobre `frame` é `frame-accent`.
- **Anel de foco só pelo teclado** (como o `:focus-visible`): na web, clicar num botão não mostra o anel; chegar nele com Tab mostra. Campos de texto mostram o anel também no clique.
- **Cor da escola:** nas telas do responsável e do aluno, `school` substitui `brand` no cabeçalho, no escudo e no botão principal. Se a cor escolhida não der 4,5:1 com branco, `on-school` passa a ser `ink`. Nunca use `school` nas telas do dono.
- **Status de cobrança** sempre como chip com palavra e ícone, nunca só a cor:

| Status (`invoices.status`) | Chip | Cores | Ícone |
| --- | --- | --- | --- |
| `paid` | Pago | `success` sobre `success-tint` | check |
| `paid_manual` | Pago por fora | `success` sobre `success-tint` | check |
| `pending` | Pendente | `warning` sobre `warning-tint` | relógio |
| `overdue` | Atrasado | `danger` sobre `danger-tint` | alerta |
| `cancelled` | Cancelada | `ink-muted` sobre `surface`, borda `border-strong` | x |

- Laranja (`streak`) só na sequência de presença. Em mais nada.

## Tipografia

- **Inter** (`sans`) em toda a interface. Números tabulares (`fontVariant: ['tabular-nums']`) onde houver valores ou datas em coluna.
- **Barlow Condensed** (`display`, peso 700) só para números grandes: total recebido, valor da mensalidade, contagem da sequência. Nunca em texto corrido nem em botões.

| Estilo | Fonte | Tamanho / altura | Peso | Uso |
| --- | --- | --- | --- | --- |
| `display-xl` | Barlow Condensed | 44 / 44 | 700 | Total do mês no painel financeiro |
| `display-lg` | Barlow Condensed | 36 / 38 | 700 | Valor da mensalidade na tela do responsável, número da sequência |
| `display-md` | Barlow Condensed | 28 / 30 | 700 | Números de destaque em cartões menores |
| `title-xl` | Inter | 40 / 44 | 700 | Título da tela e saudação do início no topo da web larga (direção A) |
| `title` | Inter | 22 / 28 | 700 | Título da tela (no topo do celular) |
| `heading` | Inter | 17 / 24 | 700 | Título de cartão e de seção |
| `body` | Inter | 16 / 24 | 400 | Texto corrido e itens de lista (nunca abaixo de 16) |
| `body-strong` | Inter | 16 / 24 | 600 | Nomes em listas |
| `label` | Inter | 14 / 20 | 600 | Botões, chips, rótulos de campo |
| `caption` | Inter | 13 / 18 | 400 | Datas e informações de apoio |
| `micro` | Inter | 12 / 16 | 600 | Rótulos da barra de navegação. Menor tamanho permitido |

As duas fontes vêm do Google Fonts. No app, carregue com `expo-font` (`@expo-google-fonts/inter` e `@expo-google-fonts/barlow-condensed`).

## Espaço, toque e raios

- Espaçamentos: `space-1` 4, `space-2` 8, `space-3` 12, `space-4` 16, `space-5` 20, `space-6` 24, `space-8` 32, `space-10` 40.
- Margem lateral das telas e padding de cartões: `space-4`. Entre seções: `space-6`.
- **Moldura (direção A):** a partir de `size-wide-min` (768), menu lateral de `size-sidebar` em `frame` e topo `frame` com as linhas de campo, busca e sininho; abaixo disso, barra de navegação inferior (só nas telas raiz: Início, Chamada, Turmas, Alunos) e topo `frame` com voltar. Quem aplica é o `AppFrame` (`src/frame/`).
- Largura do conteúdo na web larga: listas e início até `size-page-max`; formulários e telas de um item numa coluna de até `size-form-max`, alinhada à esquerda. No celular, a largura toda. Quem aplica é a `Screen` (`width="page"` ou `"form"`). As telas de entrada (login, onboarding) usam o `AuthFrame`, com o cartão de `size-content-max`.
- Toda área tocável tem pelo menos `size-touch` (44). Botão principal: `size-button` (52), largura total no celular. Ícones: `size-icon` (24).
- Raios: `radius-sm` 8 (campos), `radius-md` 12 (botões), `radius-lg` 16 (cartões), `radius-pill` 999 (chips e barras).

## Componentes-base

| Componente | Regras |
| --- | --- |
| Botão principal | Fundo `brand` (ou `school` nas telas do responsável), texto `on-brand` em `label` peso 700, altura `size-button`, `radius-md`. Um por tela. Estados: pressionado (`brand-strong`), desabilitado, carregando. Encolhe para 97% no toque; na web, anel de 4px `brand-ring` no hover |
| Botão secundário | Fundo `surface-raised`, borda 1px `border-strong`, texto `ink`; fundo `surface` no hover |
| Botões sobre o topo escuro | `primaryOnFrame`: `brand-bright` com `shadow-button-brand` (a ação principal da tela no topo). `ghostOnFrame`: transparente, borda `frame-line`, texto `on-frame`. Ícone opcional à esquerda |
| Chip de status | `radius-pill`, `label`, palavra + ícone, cores da tabela de status |
| Cartão | `surface-raised`, `radius-lg`, padding `space-4`, `shadow-card`. Na web, ao passar o mouse sobe 3px e troca para `shadow-card-hover` (200 ms); com "reduzir movimento", só a sombra muda |
| Linha de lista | Nome em `body-strong`, detalhe em `caption`, ação à direita com área de `size-touch`, divisória em `border`. Tocável (`onPress`): a linha inteira é um botão para o leitor de tela, com seta `ChevronRight` em `ink-muted` à direita e fundo `surface` enquanto pressionada ou com o mouse em cima (150 ms) |
| Campo de texto | Fundo `surface-raised`, borda `border-strong`, `radius-sm`, rótulo em `label` acima, erro em `danger` abaixo |
| Campo de hora (`TimeField`) | Web: o campo nativo do navegador (`input type="time"`), com digitação e setas, sem `step` (aceita qualquer minuto, ex.: 18:10), com a mesma cara do campo de texto (borda, fonte, anel de foco, erro em `danger` ligado ao campo) e `color-scheme` do tema. Celular: o campo de texto com máscara ("1830" vira "18:30") e teclado numérico. Sem biblioteca |
| Topo (`FrameHeader`) | Em todas as telas da escola, fundo `frame`. Celular: voltar 44×44 (`ChevronLeft` em `on-frame`, rótulo "Voltar"; sem tela anterior, leva ao início ou à tela pai), linha pequena em `frame-accent`, título em `title` (cabeçalho para o leitor de tela; só a chamada usa `display-lg` no nome da turma), placar opcional e as ações embaixo do título. Telas raiz (Início, Chamada, Turmas, Alunos) não têm voltar. Web larga: linhas de campo no fundo, busca e sininho em cima, título em `title-xl` e as ações à direita; no início, os cartões sobem `space-16` por cima |
| Lista em colunas (`DataRow`, `DataHeader`) | Mesma linha nos dois layouts: na web larga, colunas com cabeçalho em `micro` maiúsculo e fundo `surface` no hover; no celular, a linha de lista empilhada. Coluna que o papel não pode ver (ex.: "Responsável" para o coach) não aparece |
| Dias da semana (`DayPicker`) | Chips `radius-pill` com a sigla, na ordem da tela: segunda primeiro (no banco, 0 = domingo). Marcado: fundo `brand-tint`, borda 2px `brand`, texto `brand` em `label` peso 700 e ícone check, nunca só a cor. Desmarcado: `surface-raised`, borda 1px `border-strong`, texto `ink`. Grade de 4 colunas de largura igual (Seg a Qui; Sex a Dom, com a mesma largura): cada chip tem pelo menos 44×44, o conteúdo fica centralizado na vertical e nada muda de tamanho ao marcar. Leitor de tela: caixa de seleção com o nome completo ("segunda-feira") e o estado marcado/desmarcado |
| Filtro (`FilterChips`) | Escolha única numa linha de chips com rolagem horizontal, sem quebrar linha (ex.: "Todas", as turmas, "Sem turma"). Mesmo chip do `DayPicker` (`SelectableChip`): marcado com fundo `brand-tint`, borda 2px `brand`, texto em negrito e ícone check; pelo menos 44×44. Leitor de tela: grupo `radiogroup` com o nome do filtro, cada chip um radio com o estado marcado |
| Escolha de uma opção (`ChoiceList`) | Lista na própria tela, uma linha por opção (título e detalhe em `caption`), a linha inteira tocável com pelo menos 44 px, `radius-md`. Marcada: ícone check, título em `body-strong` e `brand`, borda 2px `brand` e fundo `brand-tint`; desmarcada: `surface-raised`, borda 1px `border-strong`, título em `body`. O lugar do check fica reservado (o texto não pula). Leitor de tela: radio com o estado marcado, nome "título, detalhe". Quem usa ordena (turmas em ordem alfabética) |
| Caixa de marcar (`CheckboxRow`, tarefa 17) | Caixa de `size-icon` com o rótulo ao lado; a linha inteira tocável com pelo menos `size-touch`. Marcada: fundo `brand` com o check em `on-brand` (nunca só a cor); desmarcada: `surface-raised` com borda 2px `border-strong` (`danger` com erro). Erro em `caption` `danger` embaixo. Leitor de tela: `checkbox` com o estado e o rótulo. Usada no aceite dos termos e no consentimento do WhatsApp; serve para o aceite do dono (tarefa 26) |
| Confirmação (`ConfirmCard`) | Cartão dentro da tela, no lugar de um diálogo (o `Alert` não funciona na web): título em `heading` (cabeçalho), texto e as ações como botões secundários, na ordem da tela; o botão principal da tela continua sendo um só. Borda 1px `border-strong`. Ao aparecer, o leitor de tela vai para o título e o texto é anunciado (região viva). Usado para arquivar turma com alunos, tirar da última turma e inativar aluno; serve para cancelar treino e cobrança |
| Selo (`Tag`) | Pílula pequena com palavra e ícone, em `label`. Tons de status (`success`, `warning`, `danger`) só para pago, pendente e atrasado, sempre com ícone; `neutral` (fundo `surface`, borda `border`) para "Mais tarde", "Demonstração", "Aberto no WhatsApp"; `live` é o "Agora" do treino acontecendo, com o ponto `streak` pulsando em `motion-pulse` (parado com "reduzir movimento") |
| Link de texto (`TextLink`) | Texto em `label` negrito, `brand` (ou `danger` só para "Cobrar pelo WhatsApp"), seta opcional, área de toque de 44 px e anel de foco do teclado. Para ações secundárias dentro de cartões ("Ver semana"); a ação principal continua sendo `Button` |
| Filtro da lista (`FilterField`) | "Filtrar por nome" com ícone de filtro, borda `border-strong` como o `TextField` e "x" para limpar. Filtra só a lista da tela (nome do aluno e do responsável, pelo começo das palavras); a busca do topo é a geral. Web larga: no cabeçalho do cartão da lista, ao lado dos chips; celular: largura toda, acima dos chips |
| Lista vazia (`EmptyState`) | Ícone num círculo `surface` (borda `border`, escondido do leitor de tela) e a frase do que fazer em `body` `ink-muted`; ação opcional embaixo |
| Carregamento (`Skeleton`) | Linhas imitando a lista (círculo de 44 px e duas barras em `border`), pulsando em `motion-pulse`; parado com "reduzir movimento". Para o leitor de tela, `progressbar` com "Carregando os alunos". Substitui o indicador girando nas listas e no início |
| Barra de navegação | Fixa no rodapé do celular, só nas telas raiz. No máximo 5 itens, ícone `size-icon` + rótulo `micro`, item ativo em `brand` com peso 700 |
| Valor em dinheiro | Sempre `R$ 150,00`, em `ink`, números tabulares. Formatação em `packages/shared` |
| Selos (`StatusChip`, `AttendanceChip`) | Ao trocar de estado, entram crescendo de 80% a 100% (250 ms). Não animam ao abrir a tela |
| Barra de progresso (`ProgressBar`) | Trilho `radius-pill` de `space-2` de altura. `brand` sobre `border` em cartões; `frame-success` sobre `frame-line` no topo escuro. Cresce da esquerda em 1 s ao aparecer. Decorativa: o número vai em texto |
| Iniciais (`Avatar`) | Círculo de 44px, iniciais em `label` peso 700: `brand` sobre `brand-tint` (alunos) ou `on-brand` sobre `brand` (a escola) |
| Busca (`SearchField`) | No topo escuro: ícone de lupa, "Buscar aluno ou turma", borda `frame-line`, `radius-md`, altura `size-touch`; "Ctrl K" à direita na web larga |
| Avisos (`NotificationsButton`) | Sininho 44×44 com borda `frame-line` no topo escuro, rótulo "Avisos". Abre um balão |
| Balão (`Popover`) | `surface-raised`, `radius-lg`, `shadow-popover`, largura até `size-popover`; fecha ao tocar fora, no Esc e no voltar do Android |
| Janela (`Dialog`) | Para listas que não cabem num balão (ex.: mensagens aos pais). Web larga: centralizada, até `size-dialog` de largura e 80% da altura, `surface-raised`, `radius-lg`, `shadow-popover`, sobre `scrim`. Celular e abaixo de `size-wide-min`: tela cheia na área segura. Título em `heading` e "Fechar" fixos no alto; só o corpo rola. Fecha no "Fechar", no Esc, no voltar do Android e tocando fora. `role="dialog"`; ao abrir, o foco vai para o título e, ao fechar, volta para quem abriu |
| Linhas de campo (`FieldLines`) | Desenho de campo em `frame-pattern` no fundo do topo escuro. Andam para a esquerda (40 s) só na web larga; paradas no celular e com "reduzir movimento" |
| Grade da semana (`WeekScheduleCard`, tarefa 30) | Treinos de segunda a domingo como agenda, no início. Horas em `size-calendar-hour` (48 px), rótulos "8h" em `caption` `ink-muted` num gutter de `size-calendar-gutter`, linha `border` a cada hora. 2 horas ou mais seguidas sem treino em nenhum dia viram uma faixa compacta "Sem treinos das 10h às 17h" (`surface`, uma linha de `caption`). Bloco: `brand-tint`, faixa de 3 px `brand` à esquerda, `radius-sm`; nome em `micro` (semana) ou `label` (um dia), quebrando por palavra, nunca letra a letra; nome inteiro no rótulo e no `title`. Turmas ao mesmo tempo dividem a coluna lado a lado (cada faixa com pelo menos `size-calendar-lane-min`; a coluna do dia cresce com o número de faixas). Hoje: número numa pílula `brand` e linha de 2 px `brand` na hora atual. Sem a largura da semana, um dia por vez com abas (escolhida cheia em `brand`, hoje com borda de 2 px e "Hoje"). Todo bloco abre a turma. Sem laranja |

## Texto e voz

- Português do Brasil, simples, como se fala na beira do campo. Trate a pessoa por "você".
- Botões dizem o que acontece: "Cobrar", "Salvar chamada", "Pagar com Pix". Nunca "OK" ou "Enviar" solto.
- Dinheiro: `R$ 1.250,00`. Datas por extenso curto: "10 de novembro", "sexta, 18h".
- Erros dizem o que houve e como resolver: "Não encontramos esse telefone. Confira o DDD e tente de novo."
- Sem emoji na interface. Sem jargão (nada de "webhook", "sincronizar", "token").
- A sequência celebra, não culpa: "12 treinos seguidos", "Faltam 2 treinos para bater a meta". Nunca "Você perdeu a sequência".

## Ícones

- Lucide (`lucide-react-native` no app), traço de 2px, tamanho `size-icon`.
- O foguinho da sequência é o único ícone preenchido, sempre em `streak`.
- Ícone sozinho, sem texto, só na barra superior e sempre com rótulo de acessibilidade.

## Marca

Ainda não existe logotipo. Até ele existir, o nome **FUTFuture** é escrito em Barlow Condensed peso 700, na cor `brand`.
