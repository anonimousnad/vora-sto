-- pesquisas_minhas devolve o papel de quem pediu: a tela decide "Responder" ou "Ver resultados" pelo que o servidor diz.
do $d$
declare def text;
begin
  select pg_get_functiondef('public.pesquisas_minhas()'::regprocedure) into def;
  def := replace(def, $a$'id', q.id, 'titulo', q.titulo,$a$, $a$'id', q.id, 'papel', pf, 'titulo', q.titulo,$a$);
  if def not like '%''papel'', pf%' then raise exception 'trecho não encontrado'; end if;
  execute def;
end $d$;
