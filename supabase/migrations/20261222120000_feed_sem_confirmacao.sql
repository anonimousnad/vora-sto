-- Feed: diretoria, financeiro, T.I. e heads não precisam confirmar a leitura dos avisos.
create or replace function public.feed_publico(p_aviso uuid) returns table (perfil_id uuid)
language sql stable security definer set search_path = public as $$
  select p.id from perfis p join feed_avisos a on a.id = p_aviso
   where p.ativo and p.perfil not in ('candidato', 'diretoria', 'financeiro', 'ti', 'lider') and p.id <> a.criado_por $$;
