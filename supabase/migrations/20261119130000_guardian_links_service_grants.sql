-- Tarefa 17, bloco 1 (correção): a guardian_page_access é security invoker e roda como
-- service_role, que chama as duas funções internas. O revoke from public da migração anterior
-- tirou o execute delas também da service role. Só ela ganha de volta; authenticated e anon
-- continuam sem.
grant execute on function public.guardian_link_token_hash(text) to service_role;
grant execute on function public.guardian_link_resolve(text) to service_role;
