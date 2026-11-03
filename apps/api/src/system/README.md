# system

Único lugar da API onde a **service role** do Supabase pode ser usada: webhooks de pagamento e jobs agendados.

Regras:

- Todo acesso com a service role filtra `school_id` explicitamente e tem teste.
- Requisições de usuário nunca passam por aqui: elas usam o token do próprio usuário.
