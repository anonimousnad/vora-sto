-- Pesquisas: o closer vê todas as perguntas gerais (de todos os agentes) e as sobre ele mesmo. Sempre sem nomes e em ordem aleatória.
do $d$
declare def text;
begin
  select pg_get_functiondef('public.pesquisa_resultados(uuid)'::regprocedure) into def;
  def := replace(def, $q$'geral', pesquisa_bloco(p_id, coalesce(kv, '{}'), null, true, eq));$q$, $q$'geral', pesquisa_bloco(p_id, coalesce(kg, '{}'), null, true, null, false));$q$);
  if def not like '%coalesce(kg, ''{}''), null, true, null, false)%' then raise exception 'pesquisa_resultados: trecho não encontrado'; end if;
  execute def;
end $d$;
