-- Dados fictícios para desenvolvimento. Nunca use dados reais aqui.
-- Aplicar no projeto de dev: pnpm supabase db push --remote --include-seed
-- Sem membros: membros exigem usuários em auth.users (os testes criam os seus).

insert into public.schools (id, name, phone, city, state)
values
  ('00000000-0000-4000-8000-000000000001', 'Escolinha Bola de Ouro', '+5512900000001', 'Taubaté', 'SP'),
  ('00000000-0000-4000-8000-000000000002', 'Fut Kids Exemplo', '+5512900000002', 'São José dos Campos', 'SP')
on conflict (id) do nothing;

-- Turmas fictícias (0 = domingo ... 6 = sábado).
insert into public.class_groups (id, school_id, name, weekdays, start_time, end_time, category, capacity)
values
  ('00000000-0000-4000-8000-0000000000a1', '00000000-0000-4000-8000-000000000001', 'Sub-9 manhã', '{2,4}', '08:00', '09:00', 'Sub-9', 20),
  ('00000000-0000-4000-8000-0000000000a2', '00000000-0000-4000-8000-000000000001', 'Sub-13 noite', '{1,3,5}', '18:30', '20:00', 'Sub-13', null),
  ('00000000-0000-4000-8000-0000000000b1', '00000000-0000-4000-8000-000000000002', 'Fut7 sábado', '{6}', '09:00', '10:30', null, null),
  ('00000000-0000-4000-8000-0000000000b2', '00000000-0000-4000-8000-000000000002', 'Futsal Sub-11', '{1,3}', '17:00', '18:00', 'Sub-11', 16)
on conflict (id) do nothing;
