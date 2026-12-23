-- Pesquisas: nas perguntas gerais, o closer de equipe vê só as respostas da equipe dele (o closer geral vê todas).
do $d$
declare def text;
begin
  select pg_get_functiondef('public.pesquisa_resultados(uuid)'::regprocedure) into def;
  def := replace(def, $q$'geral', pesquisa_bloco(p_id, coalesce(kg, '{}'), null, true, null, false));$q$, $q$'geral', pesquisa_bloco(p_id, coalesce(kg, '{}'), null, true, eq, false));$q$);
  if def not like '%coalesce(kg, ''{}''), null, true, eq, false)%' then raise exception 'pesquisa_resultados: trecho não encontrado'; end if;
  execute def;
end $d$;
