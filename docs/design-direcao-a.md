# Direção visual A · Placar

Escolhida pelo Lucas em 04/11/2026, entre três direções desenhadas no canvas "FUTFuture: redesign web e app" (A · Placar, B · Campo aberto, C · Arquibancada). Este arquivo traduz o desenho em regras para o código. Quando algo aqui contradiz `docs/design-system.md`, vale este arquivo, e o design system deve ser atualizado junto.

**Ideia em uma frase:** cara de transmissão esportiva. Moldura azul-marinho (menu e topo), conteúdo em fundo claro para ler no sol, números grandes como num placar.

## O que muda em relação ao design system atual

| Antes | Agora |
| --- | --- |
| Sem sombras; cartão separado do fundo só pela cor | Cartões com sombra suave e elevação ao passar o mouse |
| Telas sem moldura; na web, a coluna do celular centralizada | Web com menu lateral fixo azul-marinho e topo azul-marinho; celular com topo azul-marinho |
| Nenhum movimento | Movimentos curtos em toque, hover, troca de estado e carregamento, sempre respeitando "reduzir movimento" |
| Raio dos cartões 16 | Mantém 16 nos cartões, 12 nos botões e campos de busca |

Continuam valendo: azul do FUTFuture para ações; laranja só para a sequência de presença; verde, âmbar e vermelho só para status (pago/presente, pendente, atrasado/faltou), sempre com palavra e ícone; Inter na interface e Barlow Condensed nos números grandes; área de toque mínima de 44 px; contraste de 4,5:1 ou mais.

## Cores novas

| Token | Valor | Uso |
| --- | --- | --- |
| `frame` | `#0B1220` | Fundo do menu lateral (web) e do topo (web e celular) |
| `on-frame` | `#FFFFFF` | Títulos sobre `frame` |
| `on-frame-muted` | `#CBD5E1` | Texto de apoio e itens de menu inativos sobre `frame` |
| `frame-accent` | `#93C5FD` | Data e rótulos pequenos em destaque sobre `frame` (contraste 9:1) |
| `frame-line` | `rgba(255,255,255,.18)` | Bordas de campos e botões fantasma sobre `frame` |
| `brand-bright` | `#2563EB` | Botão principal sobre `frame` (contraste com branco 5,2:1) |
| `frame-success` | `#22C55E` | Barra de progresso de presentes no topo da chamada, sobre `frame` (o `success` dos selos fica apagado sobre o frame). Não usar sobre `surface` |
| `scrim` | claro `rgba(15,23,42,.48)`, escuro `rgba(0,0,0,.64)` | Fundo escurecido atrás das janelas (`Dialog`) na web larga (tarefa 31) |

`surface` (`#F4F6FA`) continua como fundo do conteúdo e `surface-raised` (`#FFFFFF`) dos cartões.

## Tipografia nova

| Token | Valor | Uso |
| --- | --- | --- |
| `title-xl` | Inter 700, 40 / 44 | Título da tela e saudação do início no topo da web larga ("Bom dia, Lucas"). No celular, o título usa `title` (22 / 28) |

A Barlow Condensed fica para os números grandes (placar, cartões de resumo, horários dos treinos, sequências) e para o nome da turma no topo da chamada no celular.

## Sombras e elevação

| Token | Valor | Uso |
| --- | --- | --- |
| `shadow-card` | `0 1px 2px rgba(15,23,42,.06), 0 10px 28px rgba(15,23,42,.08)` | Cartões em repouso |
| `shadow-card-hover` | `0 2px 4px rgba(15,23,42,.06), 0 18px 40px rgba(15,23,42,.14)` | Cartão ao passar o mouse (sobe 3 px) |
| `shadow-button-brand` | `0 8px 24px rgba(37,99,235,.45)` | Botão principal sobre `frame` |
| `shadow-sheet` | `0 -8px 24px rgba(15,23,42,.08)` | Barra fixa de ação no rodapé do celular |
| `shadow-popover` | `0 2px 6px rgba(15,23,42,.10), 0 24px 48px rgba(15,23,42,.24)` | Resultados da busca, menus |

No React Native, sombra no Android vira `elevation`; usar `boxShadow` (suportado no RN novo) quando disponível e conferir nos dois sistemas.

## Movimento

| Interação | Efeito | Duração |
| --- | --- | --- |
| Hover em cartão (web) | Sobe 3 px e troca para `shadow-card-hover` | 200 ms |
| Toque em botão | Encolhe para 97% | 120 ms |
| Hover em botão principal (web) | Anel de 4 px `rgba(96,165,250,.35)` | 200 ms |
| Hover em linha de lista | Fundo `surface` | 150 ms |
| Troca de estado (presente/faltou) | Selo entra crescendo de 80% a 100% | 250 ms |
| Barra de progresso | Cresce da esquerda ao aparecer | 1 s |
| "Acontecendo agora" | Ponto laranja pulsando | 1,6 s em loop |
| Fundo do topo (web) | Linhas de campo (traço `#60A5FA` a 14% de opacidade) andando devagar para a esquerda | 40 s em loop |

Com "reduzir movimento" ligado no sistema: sem loops, sem deslocamento no hover; só troca de cor.

## Tokens da landing e da abertura (tarefa 29)

Acrescentados em 06/11/2026 para a landing pública (`docs/design/landing/`), com o OK do Lucas. Valem para a landing e a abertura. Antes de usar em outra tela, pergunte.

| Token | Valor | Uso |
| --- | --- | --- |
| `streak-tint` | `#FFF7ED` | Fundo do destaque da sequência (foguinho e número) |
| `streak-deep` | `#9A3412` | Legenda dentro do destaque da sequência |
| `frame-streak` | `#FDBA74` | Ícone do cone na abertura, sobre `frame` |
| `on-frame-subtle` | `#94A3B8` | Legenda curta e o "/6" do placar sobre `frame` (13 px ou mais) |
| `pitch-line` / `pitch-stripe` | `rgba(96,165,250,.22)` / `rgba(255,255,255,.02)` | Linhas e faixas do gramado do campo do hero |
| `frame-sweep` | `rgba(147,197,253,.12)` | Centro da luz que varre o gramado do hero |
| `card-spotlight` | `rgba(37,99,235,.08)` | Brilho que segue o cursor nos cartões do mosaico (só web com mouse) |
| `frame-divider` | `rgba(255,255,255,.08)` | Linha fina entre cabeçalho, hero e faixa |
| `frame-accent-tint` / `frame-accent-line` | `rgba(147,197,253,.14)` / `.28` | Fundo e borda dos ícones sobre `frame` |
| `frame-glow` | `rgba(37,99,235,.22)` | Brilho em volta do selo na abertura |
| `device-bezel` | `#1E293B` | Moldura do celular de demonstração |
| `landing-hero` / `landing-hero-sm` | Inter 800, 68/68 (letras −2,5 px) e 44/46 (−1,5 px) | Título do hero (computador / celular) |
| `landing-section`, `-md`, `-sm`, `-xs` | Inter 800, 56/58 (−2 px), 48/52, 44/48 (−1,5 px), 34/38 (−1 px) | Títulos de seção; `-xs` em todas no celular |
| `landing-title-lg` | Inter 800, 26/32 | Título do painel das abas e dos cartões largos |
| `landing-lead` | Inter 400, 19/30 | Texto de apoio do hero |
| `landing-nav` | Inter 500, 15/20 | Links do cabeçalho e do rodapé |
| `landing-eyebrow` | Inter 700, 13/18, letras 1,6 px | Rótulo em maiúsculas acima do título da seção (contraste com o título apertado) |
| `display-scoreboard` / `-sm` | Barlow 700, 120/104 e 72/66 | Números do placar de estádio (computador / celular) |
| `opening-tag` | Inter 600, 20/28 | "Sua escolinha em boas mãos." na abertura |
| `display-step` / `display-fact` | Barlow 700, 72/64 e 64/60 | Números dos passos e dos fatos |
| `display-marquee` | Barlow 700, 22/26, letras 1 px | Faixa de modalidades |
| `display-opening` / `display-opening-badge` | Barlow 700, 54 e 64 | Nome e selo "10" na abertura |
| `radius-xl` / `radius-xxl` | 20 / 28 | Cartões da landing / blocos grandes |
| `shadow-device`, `shadow-brand-block`, `shadow-badge-glow` | ver `design/tokens.json` | Celular do hero, bloco azul, selo da abertura |
| `shadow-float` | brilho fino em cima + sombra em camadas | Cartões que flutuam sobre o hero (Pix, sequência) |
| `motion-marquee`, `-float`, `-toast`, `-reveal` | 28 s, 6 s, 9 s, 1 s | Faixa, flutuação, aviso do Pix, entrada das seções |
| `motion-opening` / `motion-opening-short` | 3 s / 1,2 s | Abertura completa / curta |
| `motion-pitch-draw` / `motion-sweep` | 1,6 s / 14 s | Linhas do campo do hero se desenhando / luz no gramado (só web larga) |
| `size-landing-max`, `-wide`, `-narrow` | 1200 / 960 / 640 | Largura máxima e cortes da landing |

O cabeçalho da landing é sólido em `frame` em qualquer ponto da rolagem (o translúcido virava cinza sobre o conteúdo claro).

Fontes: a landing carrega também Inter 500 e 800 (mesmo pacote `@expo-google-fonts/inter`).

## Tamanhos novos (tarefa 30)

| Token | Valor | Uso |
| --- | --- | --- |
| `size-calendar-hour` | 48 px | Altura de uma hora na grade da semana (12 px a cada 15 min) |
| `size-calendar-gutter` | 40 px | Coluna dos rótulos de hora da grade |
| `size-calendar-lane-min` | 60 px | Largura mínima de uma faixa da grade; se a semana não cabe, um dia por vez |
| `size-column-min` | 320 px | Web larga: largura mínima de uma coluna que divide a linha (lado direito do início, título do topo ao lado das ações). Abaixo dela, a outra coluna desce |

## Layout

**Web (tela larga):**
- Menu lateral de 248 px em `frame`: logotipo no topo; itens de 44 px de altura com ícone e texto; item ativo com fundo `brand` e texto branco; no rodapé, cartão da escola (iniciais, nome, cidade, número de alunos).
- Topo do conteúdo em `frame`, com as linhas de campo no fundo: busca "Buscar aluno ou turma" (atalho Ctrl K), sininho de avisos, data, saudação e as ações principais da tela.
- Conteúdo em `surface`, largura máxima de 1120 a 1216 px. Os primeiros cartões sobem 64 px por cima do topo escuro.
- Abaixo de 768 px, o menu lateral vira barra de navegação inferior (como no celular).
- Início na web larga: as duas colunas (3:2) só ficam lado a lado se a da direita tiver `size-column-min`; abaixo disso (ex.: 768 px, uns 420 px de conteúdo), uma coluna só e os cartões de resumo no carrossel do celular. No topo, as ações descem para baixo do título quando ele ficaria com menos de `size-column-min`.
- Janelas (`Dialog`, tarefa 31): centralizadas, até `size-dialog` (560 px) de largura e 80% da altura, sobre `scrim`; título e "Fechar" fixos no alto e só a lista rola. No celular e abaixo de 768 px, tela cheia.

**Celular:**
- Topo em `frame` com voltar (44 × 44), título e o placar da tela (ex.: "14/16" na chamada).
- Conteúdo em `surface`, cartões brancos.
- Ação principal numa barra fixa no rodapé, com `shadow-sheet`.

## Busca

- Campo "Buscar aluno ou turma". Encontra também pelo nome do responsável ("mãe: Carla Lima"), sem citar isso no texto do campo.
- Ignora acentos e maiúsculas. Mostra até 6 resultados, com selo (iniciais do aluno ou "T" de turma), nome, detalhe e tipo.
- Sem resultado: "Nenhum aluno ou turma com "{texto}"."

## Telas de referência no canvas

Imagens exportadas em `docs/design/` (`direcao-a-inicio-computador.png` e `direcao-a-chamada-celular.png`). Compare a tela implementada com elas.

- A · Placar · Início no computador: menu, topo, busca, quatro cartões de resumo (alunos ativos, presença da semana por dia, recebido no mês com pagos e pendentes, atrasados com "Cobrar pelo WhatsApp"), treinos de hoje (o que está acontecendo mostra o andamento da chamada e "Continuar"), sumidos dos treinos com "Mandar mensagem aos pais" e maiores sequências.
- A · Placar · Chamada no celular: topo com turma, horário e placar de presentes; todos começam presentes; um toque marca falta; selo "Presente"/"Faltou" com ícone; sequência em laranja; "Salvar chamada" fixo no rodapé.

Os números das telas são fictícios.
.
