-- Pesquisas: STO e diretoria também veem quem respondeu (como os heads). O closer continua sem nomes.
do $d$
declare def text;
begin
  select pg_get_functiondef('public.pesquisa_resultados(uuid)'::regprocedure) into def;
  def := replace(def, $q$'geral', pesquisa_bloco(p_id, kg, null, true, null), 'closers', '[]'::jsonb);$q$,
                      $q$'geral', pesquisa_bloco(p_id, kg, null, true, null, true), 'closers', '[]'::jsonb, 'nomes', true);$q$);
  def := replace(def, $q$'perguntas', pesquisa_bloco(p_id, kc, c.id, false, null)) end));$q$,
                      $q$'perguntas', pesquisa_bloco(p_id, kc, c.id, false, null, true)) end));$q$);
  if (length(def) - length(replace(def, 'null, true)', ''))) / length('null, true)') < 2 then raise exception 'pesquisa_resultados: trecho não encontrado'; end if;
  execute def;
end $d$;
