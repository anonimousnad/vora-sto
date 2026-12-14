-- Documentos: só a diretoria cria espaços (pastas da raiz). O STO usa os espaços compartilhados com ele.
create or replace function public.doc_pode_criar(p_pai uuid) returns boolean language sql stable security definer set search_path = public as $$
  select case when p_pai is null then coalesce(public.meu_perfil() = 'diretoria', false) else public.doc_edita(p_pai) end $$;
grant execute on function public.doc_pode_criar(uuid) to authenticated;
