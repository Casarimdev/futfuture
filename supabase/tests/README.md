# Testes de banco

Testes de isolamento (RLS) que rodam contra o projeto Supabase de desenvolvimento com `pnpm db:test`.
Ficam fora do `pnpm test` e do CI porque precisam das chaves do `.env`.

## Como rodar

1. Aplique as migrações no projeto de dev: `pnpm db:migrate` (pede a senha do banco).
2. Confira no `.env` da raiz: `SUPABASE_URL`, `SUPABASE_PUBLISHABLE_KEY` e `SUPABASE_SECRET_KEY`.
3. `pnpm db:test`.

## O que os testes fazem

- Criam usuários fictícios (`rls-<papel>-<uuid>@example.test`, senha aleatória) com a secret key e entram com cada um usando a publishable key. Assim cada requisição usa o token do usuário e o RLS vale de verdade.
- A secret key serve só para preparar e conferir os dados (ler sem RLS para provar que nada mudou) e para limpar.
- No fim (`afterAll`), apagam as escolas e os usuários que criaram. Se um teste for interrompido no meio, pode sobrar usuário `rls-...@example.test` no projeto de dev; é seguro apagar pelo painel do Supabase.

## Regra para tabelas novas

Toda tabela com `school_id` ganha aqui um teste com duas escolas e usuários diferentes provando que o usuário da escola A não lê, não insere, não altera e não apaga nada da escola B.

Arquivos:

- `helpers.ts`: clientes (admin, anon, usuário logado), criação e limpeza de usuários, escolas, turmas e alunos. Membros entram pelo caminho do app (`addMember`: convite e aceite).
- `schools-and-members.test.ts`: `schools`, `school_members` (sem insert direto; o owner troca só admin e coach), `create_school` e a proteção do último owner.
- `school-invites.test.ts`: `school_invites` e as funções de convite (só o hash no banco, validade de 7 dias, limite de 20 pendentes, usado, vencido, cancelado, inexistente, de outra escola, aceite simultâneo, coach convidado faz a chamada) e `list_school_members`.
- `create-school.test.ts`: regras do `create_school` (uma escola por owner, chamadas simultâneas).
- `class-groups.test.ts`: `class_groups` (quem cria e edita, sem delete, isolamento entre escolas e as regras de dias e horário).
- `students.test.ts`: `guardians`, `students`, `enrollments` e as funções de alunos (irmãos no mesmo responsável, coach sem acesso aos responsáveis nem a `student_personal_data` (CPF, nascimento e observações, só owner e admin), FK composta entre escolas, matrícula aberta só para aluno ativo em turma ativa, `archive_class_group`, apagar a escola em cascata).
- `imports.test.ts`: `imports` e `import_students` (isolamento entre escolas, coach sem acesso, ponto de salvamento por linha, importar duas vezes não duplica, irmãos no mesmo responsável, `errors` sem dado pessoal, limite e tempo de 500 linhas) e o `create_student` sem turma.
- `attendance-history.test.ts`: `attendance_history` e `student_attendance_history` (corte na última falta, faltas seguidas nas duas turmas, `recent` com `null` para quem entrou depois, `p_before_*`, inativo fora do modo escola, 1001 presenças seguidas sem corte de 1000 linhas, coach só com ids, datas e status, isolamento entre escolas).

## Conferências manuais

- `sql/personal-data-counts.sql`: contagens (sem valores) dos alunos com data de nascimento, CPF e observações, para comparar antes e depois da migração da tarefa 24 no SQL Editor.
