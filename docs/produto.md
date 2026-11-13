# Produto

## Em uma frase

Sistema de gestão para escolinhas esportivas que faz a escola receber as mensalidades no automático no mesmo dia em que começa a usar, sem correr atrás de pai e sem planilha.

## Para quem

- **Dono da escolinha** (muitas vezes também é o professor). Escolinha independente, de bairro, 20 a 150 alunos, hoje controla tudo no WhatsApp, caderno ou planilha.
- **Treinador**: faz a chamada e se comunica com a turma.
- **Responsável (pai, mãe)**: paga a mensalidade e acompanha o filho.

Primeiro mercado: futebol, futsal e fut7 em Taubaté e no Vale do Paraíba (São José dos Campos, Jacareí, Pindamonhangaba, Caçapava), onde o Lucas tem contatos no futebol de base.

## O problema

- O dono perde horas por mês cobrando mensalidade pelo WhatsApp e conferindo extrato.
- Pai esquece ou atrasa; a inadimplência come o caixa.
- Aluno que some dos treinos vira mensalidade perdida e ninguém percebe a tempo.

## Concorrência

- **AppFUT:** feito para escolinha, completo, gratuito para a gestão, cobra R$ 2,15 a R$ 2,50 por Pix recebido. A maioria das escolas cadastradas não chega a usar de verdade, não tem Pix Automático e quase não tem presença no estado de SP.
- **AppFUT, atualização (site visto em 04/11/2026):** evoluiu bastante desde a primeira análise. Diz ter 699 escolas e 13,5 mil alunos cadastrados, em 24 estados. Agora tem régua de cobrança por WhatsApp (até 8 mensagens; WhatsApp pago à parte, R$ 0,35 a R$ 0,45 por mensagem), app do responsável, assistente de IA que responde sobre os dados da escola, CRM de aula experimental, biblioteca de treinos em 3D e avaliação de atletas. Continua sem mensalidade fixa, com taxa por Pix.
- **Next Fit:** sistema grande e genérico para academias, studios, lutas e escolas de esportes (mais de 18 mil negócios, muito investimento e influenciadores). Já tem cobrança recorrente, Pix Automático, WhatsApp e IA. Foi pensado para o aluno adulto que usa o próprio app; para escolinha de criança, não mostra cadastro de responsável nem nada específico de futebol.

- **Tecnofit:** mesmo perfil do Next Fit (Curitiba, cerca de 10 mil clientes, forte em academias e box de cross, integração com o Wellhub). Tem Pix Automático. O app do aluno entra com o e-mail e o CPF do próprio aluno, ou seja, também é pensado para adulto.

- **Canchero:** focado em escolinha de futebol, lançando agora (nov/2026, cerca de 200 seguidores, ligado a uma agência de marketing). Promete alunos e responsáveis, turmas, quadras, cobranças, avaliação técnica e comportamental, e horas dos professores para pagamento. Teste grátis de 7 dias, o que sugere mensalidade fixa. Mesmo discurso de "gestão de quem entende de campo".

- **LEP (lepapp.com.br):** empresa de **Lorena (SP), no Vale do Paraíba**. App genérico de agendamento e cobrança (barbearia, clínica, academia, aula particular, escola de esportes), com 10 mil+ downloads e nota 4,9. Tem cobrança automática por WhatsApp, Pix, cartão e boleto, split para professores, turmas, presença e mensalidades, além de um app de torneios (LEP Torneios). **Pelo menos 2 escolinhas de Taubaté já usam** (depoimentos vistos em nov/2026). É o concorrente mais relevante para o nosso primeiro mercado.

O maior concorrente de todos ainda é o caderno, a planilha e o WhatsApp.

Dois sistemas grandes, com dinheiro, atendem "escolas de esportes" mas não se especializaram em escolinha de criança. Isso pode ser uma brecha ou um sinal de que o segmento paga pouco. As entrevistas precisam responder qual dos dois.

**Onde ganhamos:** foco total em escolinha de criança (o responsável é o usuário principal, o treinador faz a chamada), simplicidade, coisas de futebol (categorias, campeonatos) e implantação presencial feita por quem conhece o futebol de base da região. Pix Automático é o mínimo esperado, não diferencial.

**Regra:** paridade de funcionalidades com o AppFUT ao longo das fases, sem copiar código, textos, telas, nome ou marca. Identidade própria.

## Nossos diferenciais

| Lacuna do concorrente | Nossa decisão |
| --- | --- |
| Pai paga manualmente todo mês | **Pix Automático** como padrão: o pai autoriza uma vez. Pix comum como alternativa |
| Cobrança pode não chegar ao pai | Telefone do responsável obrigatório, aviso por WhatsApp ligado desde o início, painel mostra quem não recebeu |
| Aluno cadastrado um por vez, com dois CPFs | **Importação por planilha** ou colando a lista do WhatsApp. CPF só quando a cobrança exigir |
| Cadeia de pré-requisitos antes de usar | **Onboarding em 3 passos**: nome da escola, alunos, mensalidade |
| Menu com 30 itens no primeiro dia | **Modo Essencial** com poucos itens; o resto aparece quando o dono ativa |
| Não cria escola pelo app | Cadastro completo pelo celular |
| Aluno adulto confirmando presença no app (Next Fit) | **Treinador faz a chamada** em segundos; o pai só acompanha |
| Sem identidade da escola | **Cor e escudo da escola** nas telas do pai |
| Sistema que prende os dados | **Exportar tudo em planilha** quando quiser |
| Ninguém presente na região | **Implantação presencial** nas primeiras escolinhas do Vale do Paraíba |

## Decisões de produto já tomadas

- **IA:** sem chat em branco e sem plano pago de IA no começo. IA aparece como ações prontas (gerar mensagem de cobrança, ver quem está sumido dos treinos, montar comunicado de jogo ou campeonato). Fase 4.
- **Sequência de presença (cálculo e exibição na Fase 1, tarefa 23; meta, ranking, lembretes e prêmios na Fase 2):** foguinho estilo Duolingo para cada aluno.
  - Conta treinos programados; treino cancelado, feriado e falta justificada não quebram a sequência.
  - Pai e aluno veem só a sequência e a meta do próprio filho. Ranking da turma só para a escola.
  - Presença marcada pelo treinador na chamada. A plataforma lembra o treinador e avisa o dono quando a chamada não foi feita.
  - Prêmios definidos e pagos pela escola ou patrocinador, nunca pela plataforma.
- **Campeonatos (Fase 3):** inscrição de atletas por planilha padronizada e validação automática de idade por categoria. Ideia a validar: organizar ou digitalizar uma copa regional como porta de entrada para conhecer todas as escolinhas da região.
- **WhatsApp sem custo enquanto o provedor não está pronto:** os botões "Cobrar" e "Mandar mensagem" abrem o WhatsApp do próprio dono com a mensagem pronta (link `wa.me`). O envio automático (lembretes) usa a API oficial e entra depois.
- **Direção visual A · Placar** (04/11/2026): `docs/design-direcao-a.md`.
- **Pix Automático só para escola com CNPJ.** É regra do Banco Central (o recebedor precisa ser empresa), e alguns provedores exigem CNPJ com 6 meses. Escola no CPF usa Pix comum com lembretes, e isso precisa ser bom também.

## Modelo de receita (hipótese a validar)

- Sem mensalidade fixa para a escola.
- Taxa por mensalidade recebida (hipótese: R$ 1,99), com lembretes por WhatsApp incluídos.
- Implantação gratuita para as 10 primeiras escolas.
- Conta de referência: uma escola com 60 alunos rende uns R$ 120 por mês. Validar nas entrevistas se faz sentido somar uma mensalidade fixa pequena.

## Critério para continuar (validação)

Nas primeiras 4 a 6 semanas, conversar com 25 a 30 donos de escolinha da região.

- **Seguir com força** se pelo menos 5 aceitarem ser piloto e 3 disserem que pagariam.
- **Repensar** se menos de 3 em 25 mostrarem interesse de verdade.
- Perguntas que não podem faltar: o que usa hoje, por que não o LEP, o Next Fit, o Tecnofit, o AppFUT ou o Canchero; se avaliação técnica do aluno e controle de horas dos professores fazem falta, quanto pagaria, e se a escola tem CNPJ (e há quanto tempo).

## Fases

| Fase | Conteúdo | Portão para a próxima |
| --- | --- | --- |
| 1 · Essencial | Escola, turmas, alunos com importação, chamada com sequência de presença e sumidos, equipe (treinadores), Pix Automático e Pix comum, avisos por WhatsApp, painel financeiro com exportação, comunicados, tela do pai sem instalar nada e com a cor da escola, app publicado nas lojas | 3 escolinhas piloto recebendo pelo sistema por 2 meses seguidos |
| 2 · Rotina completa | Cobrança avulsa, valor proporcional da mensalidade para quem entra no meio do mês (na Fase 1 paga o mês cheio, com vencimento no dia da entrada), matrícula por link, aulas experimentais, contratos, convocações, carteirinhas, site da escola, metas e ranking da sequência, "já mandei mensagem" nos sumidos, ficha do aluno com foto, missões da semana do dono, gestão e aluguel de quadras (se validado; ver abaixo) | 20 escolinhas pagando, maioria das mensalidades no Pix Automático |
| 3 · Rede | Campeonatos com importação e validação de idade, parcerias, eventos, loja, mapa, várias unidades | Organizadores de campeonato parceiros |
| 4 · Inteligência e outros esportes | Ações prontas com IA, IA do treinador, planos por frequência (vôlei, beach tennis, natação) | |

## Ideia em avaliação: gestão de quadras (12/11/2026)

Pedido do Lucas: aba "Quadras" para o dono gerenciar as quadras da escolinha e alugar horários vagos para racha. Em Taubaté, várias escolinhas têm mais de uma quadra e já alugam. **Não entra na Fase 1**: é outro cliente (o jogador do racha, não o pai do aluno) e outro fluxo de dinheiro. Entra na Fase 2 se as conversas confirmarem.

**Validar nas conversas com os donos (perguntas para `docs/entrevistas.md`):**
- Quantas quadras você tem e quantas horas por semana ficam vagas?
- Hoje você aluga? Como marca (caderno, WhatsApp, app tipo Playtomic ou similar)? Quanto isso rende por mês perto das mensalidades?
- O que dá mais trabalho: marcar, cobrar ou o mensalista que some?
- Pagaria a mais por isso, ou só usaria se viesse junto?

**Esboço de arquitetura, se aprovado:**
- `court` (quadra: nome, tipo de piso, modalidades, ativa), por escola, com RLS.
- Disponibilidade calculada: horário de funcionamento da quadra menos as turmas (`class_group` passa a ter `court_id` opcional) menos as reservas.
- `court_booking` (reserva: quadra, dia, início, fim, nome e telefone de quem alugou, valor em `amount_cents`, status, avulsa ou mensal). Constraint de exclusão no Postgres para impedir duas reservas no mesmo horário da mesma quadra.
- Grade de ocupação reaproveitando a grade da semana (tarefa 30), com turmas e reservas por quadra.
- Cobrança da reserva pelo mesmo provedor de Pix das mensalidades (tarefas 11 e 12).
- Depois: página pública da quadra com os horários livres e reserva pelo WhatsApp (mesmas regras de mensagem e custo da API oficial).

## Fora do escopo da Fase 1

Tudo o que não está na linha da Fase 1 acima. Se uma tarefa parecer precisar disso, pergunte antes.
