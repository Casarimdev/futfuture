---
target: landing pública
total_score: 23
max_score: 32
na_heuristics: 7,10
p0_count: 1
p1_count: 2
target_identity: "file:C:\\dev\\futfuture\\apps\\app\\src\\landing\\Landing.tsx"
target_fingerprint: "sha256:ed9359dae38921970e3c9cf96085cc9b2882fc3d6579fce8f4aaadad070b0c51"
target_path: "C:\\dev\\futfuture\\apps\\app\\src\\landing\\Landing.tsx"
timestamp: 2026-11-07T10-32-51Z
slug: apps-app-src-landing-landing-tsx
---
# Crítica da landing pública (apps/app/src/landing/Landing.tsx)
Method: dual-agent (A: revisão de design · B: detector + navegador)

| # | Heurística | Nota |
|---|---|---|
| 1 | Visibilidade do estado | 3 |
| 2 | Mundo real | 4 |
| 3 | Controle e liberdade | 3 |
| 4 | Consistência | 2 |
| 5 | Prevenção de erros | 3 |
| 6 | Reconhecer vs lembrar | 3 |
| 7 | Flexibilidade | n/a |
| 8 | Estética e minimalismo | 3 |
| 9 | Recuperação de erros | 2 |
| 10 | Ajuda | n/a |
| Total | | 23/32 |

Especificidade: ~75% própria (hero → placar); do mosaico para baixo, padrão de SaaS genérico.
Detector: CLI 0 achados; overlay: low-contrast real (passos esmaecidos a 35% → 1,7:1), icon-tile-stack (6), kicker-above-heading (5); nested-cards e dark-glow falsos positivos.

## Problemas prioritários
- [P0] Botão principal sem destino sem EXPO_PUBLIC_CONTACT_* (PilotCta some); todos os CTAs apontam para ele.
- [P1] Sem CTA final depois do FAQ; barra do celular não volta depois do piloto.
- [P1] "Salvar chamada" do hero é ação morta no pico; no celular, cartão "24 treinos" cobre Theo e o botão.
- [P2] Segunda metade sem linguagem de placar (problema, confiança, piloto, FAQ, rodapé).
- [P2] Buraco na última linha do mosaico; abas repetem os recursos em lista.
- [P2] Passos esmaecidos com contraste 1,7:1.

## Personas
Dono no Android: cartão cobre "Salvar chamada"; 3 celulares empilhados; piloto sem botão. Pai desconfiado: "(em breve)" no Pix, Privacidade sem link. Quem vem do caderno: Pix Automático/CNPJ sem contexto.

## Ideias de interação por seção
Problema: cartões que viram (problema → resposta). Mosaico: barras tocáveis, prévia da mensagem, grade fechada. Abas: trocam a tela de um celular. Confiança: "ver como professor" e "tirar o sinal". Piloto: passos em placar, botão sempre. FAQ: respostas que demonstram + fechamento. Rodapé: "fim de jogo" com CTA. Faixa: modalidade troca a turma do hero. Estado único da demo atravessando a página.

## Arquibancada
Sim, como camada reativa (ola ao marcar/salvar chamada, flash no Pix), parada por padrão, só web larga com mouse, fora do celular, no botão de pausa, um SVG com 3–6 grupos. Depende do "Salvar chamada" real.
