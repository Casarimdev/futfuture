-- Dados fictícios para desenvolvimento. Nunca use dados reais aqui.
-- Aplicar no projeto de dev: pnpm supabase db push --remote --include-seed
-- Sem membros: membros exigem usuários em auth.users (os testes criam os seus).

insert into public.schools (id, name, phone, city, state)
values
  ('00000000-0000-4000-8000-000000000001', 'Escolinha Bola de Ouro', '+5512900000001', 'Taubaté', 'SP'),
  ('00000000-0000-4000-8000-000000000002', 'Fut Kids Exemplo', '+5512900000002', 'São José dos Campos', 'SP')
on conflict (id) do nothing;
