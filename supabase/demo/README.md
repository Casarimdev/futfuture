# Dados de demonstração (tarefa 28)

Dois scripts SQL para rodar à mão no **SQL Editor do projeto de dev** no Supabase. Eles enchem o início de uma escola com um mês e meio de chamadas (sequências longas, sumidos, poucos "novos este mês") e depois desfazem tudo.

- `demo-seed.sql`: gera os dados.
- `demo-clear.sql`: desfaz só o que o seed fez.

**Nunca rode em produção.** Os scripts ficam fora de `supabase/migrations`, então a CLI nunca os aplica. O seed desliga dois gatilhos do banco durante a carga (veja "Por que desliga gatilhos" no fim).

## Quando rodar

Na manhã da demo (segunda, 9/11), antes de abrir o app. O seed gera treinos **até ontem**: a chamada de hoje fica para fazer ao vivo. Se rodar antes, os dias entre o seed e a demo ficam sem chamada (as sequências e os sumidos continuam valendo).

Na segunda, o cartão "Presença da semana" vai mostrar só a chamada feita ao vivo: ele conta de segunda a domingo da semana atual, e o seed vai até domingo.

## 1. Pegar o id da escola

No SQL Editor, rode:

```sql
select id, name from public.schools order by created_at;
```

Copie o `id` da escola de demonstração (algo como `3f2b6c1e-...`).

## 2. Anotar como está antes (para conferir o clear depois)

Troque `COLE-O-ID` pelo id e rode. Guarde o resultado.

```sql
select
  (select count(*) from public.sessions where school_id = 'COLE-O-ID') as treinos,
  (select count(*) from public.attendance where school_id = 'COLE-O-ID') as chamadas,
  (select md5(string_agg(id::text || created_at::text, ',' order by id))
     from public.students where school_id = 'COLE-O-ID') as alunos,
  (select md5(string_agg(id::text || start_date::text, ',' order by id))
     from public.enrollments where school_id = 'COLE-O-ID') as matriculas;
```

## 3. Rodar o seed

1. Abra `supabase/demo/demo-seed.sql` e copie o arquivo inteiro.
2. No SQL Editor, clique em **New query** e cole.
3. No topo, cole o id entre as aspas: `v_school_text constant text := '3f2b6c1e-...';`
4. Clique em **Run**. Se o editor avisar que a consulta tem operações destrutivas, confirme.

O resultado é uma tabela com o resumo: treinos e chamadas gerados, quantos alunos aparecem como novos este mês, **os nomes dos sumidos e das 5 maiores sequências** (calculados pela mesma regra do app) e avisos, se não deu para montar todos os sumidos ou sequências.

Se der erro, nada foi gravado. As mensagens dizem o que fazer:

- "Falta o id da escola": o id não foi colado, ou foi colado errado.
- "Não existe escola com esse id": confira o passo 1.
- "O seed já rodou": rode o `demo-clear.sql` antes de rodar o seed de novo.

## 4. Conferir no app

Entre na web (`pnpm dev`, http://localhost:8081) como dono da escola e confira no início:

- **Maiores sequências**: os mesmos nomes e números do resumo.
- **Sumidos dos treinos**: os mesmos nomes do resumo.
- **Alunos ativos**: "N novos este mês" com o número do resumo (3 a 5).
- **Treinos de hoje**: chamada ainda não feita, pronta para a demo.

Na tela de chamada, os treinos dos últimos dias aparecem com a chamada feita e alguns cancelados por "Chuva".

Atenção: chamadas reais feitas depois do seed contam também. Se alguém marcar presença para um sumido, ele sai da lista; é o comportamento normal do app.

## 5. Desfazer

1. Copie o `supabase/demo/demo-clear.sql` inteiro, cole numa query nova do SQL Editor e clique em **Run**. Não precisa de id.
2. O resultado mostra quantas chamadas e treinos foram apagados e quantas datas voltaram.
3. Rode de novo a consulta do passo 2 e compare: os quatro valores têm que ser iguais aos de antes, a não ser que alguém tenha feito chamada, cadastro ou matrícula de verdade nesse meio tempo.

O clear apaga também uma presença que alguém tenha mudado ou salvo depois do seed **num treino gerado ou preenchido pelo seed**. Os treinos que já existiam sem chamada e que o seed preencheu continuam lá, de novo sem chamada. Chamadas dos outros treinos, como a feita ao vivo na demo, ficam.

## O que o seed faz, em detalhe

- **Treinos**: nos dias de treino de cada turma ativa, das últimas 6 semanas até ontem. Treino com chamada real e treino cancelado ficam de fora: dado real não é tocado. Treino que já existe sem chamada nenhuma (só aberto na tela de chamada) ganha as chamadas, sem mudar o treino; o resumo conta esses à parte, em "Treinos existentes preenchidos". Uns 5% são cancelados com o motivo "Chuva", nunca nos últimos 7 dias.
- **Chamadas**: para cada treino gerado, cada aluno ativo matriculado na turma naquele dia. Presença sorteada por semana entre 85% e 95%; de quem não veio, 1 em 4 justifica.
- **Papéis**, escolhidos olhando também as chamadas reais da janela, para o início bater:
  - até 3 **sumidos**: falta comum nas 2 últimas chamadas de todas as turmas deles; só quem não veio nem justificou nas chamadas reais que estão entre essas 2 últimas;
  - até 5 **sequências longas**: presentes em tudo; só quem estava presente em todas as chamadas reais da janela, os com mais treinos. A sequência passa de 15 só para quem treina 3 vezes por semana ou está em 2 turmas;
  - até 4 **novos este mês**: cadastrados num dia deste mês;
  - os demais vêm às 2 últimas chamadas de cada turma, para ninguém virar sumido por acaso.
- **Datas**: `students.created_at` dos outros alunos ativos fica espalhado pelos 4 meses antes do primeiro treino gerado, e `enrollments.start_date` das matrículas abertas é antecipado para essa data (só se ficar mais cedo).
- **Registro**: tudo o que o seed cria ou muda fica no schema `demo_seed` (tabelas `log` e `summary`), fora da API e sem acesso para o app. O clear lê esse registro e apaga o schema no fim.
- As chamadas geradas ficam com `marked_by` vazio (chamada de verdade sempre tem quem salvou).
- As escolhas "aleatórias" saem dos ids: rodar de novo, depois do clear, no mesmo dia, dá o mesmo resultado.

## Por que desliga gatilhos

Os gatilhos `sessions_check` e `attendance_check` recusam treino e chamada com mais de 7 dias. Para gerar 6 semanas, o seed os desliga durante a carga. É a única exceção a essa regra e vale só aqui, no dev.

O seed inteiro é um bloco `do` só, que o Postgres roda numa transação: se der erro em qualquer ponto, tudo é desfeito, inclusive o desligamento, e os gatilhos continuam ligados. No fim do bloco eles são ligados de novo e conferidos. As chaves estrangeiras e os checks das tabelas continuam valendo durante a carga.

Para conferir a qualquer momento que os dois estão ligados (`O` = ligado):

```sql
select tgname, tgenabled from pg_trigger
where tgname in ('sessions_check', 'attendance_check');
```
